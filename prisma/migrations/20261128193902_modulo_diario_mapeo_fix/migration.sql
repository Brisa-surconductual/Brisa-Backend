-- =============================================================================
-- BRISA · diario · migración 0003 · ajustes estructurales (requiere 0001 y 0002 ya confirmadas)
--   1. Mapeo evento→categoría como dato versionado (RF-49 / RF-156)
--   2. Palabras mostradas persistidas y validación de la selección (RF-49)
--   3. Peso opcional por palabra para el tamaño visual (RF-49, RNF usabilidad)
--   4. Generación idempotente de sugerencias; una pendiente por usuario; EXPIRADA (RF-49)
--   5. Detección de inactividad en BD, sin job (RF-49, restricción 5)
--   6. Métricas con recálculo perezoso al cambiar el día (RF-50)
--   7. registrar_entrada vincula la sugerencia aceptada en la misma transacción
-- Nuevos SQLSTATE:  DR012 sugerencia no encontrada para el usuario
-- =============================================================================
BEGIN;

-- ----------------------------------------------------------------------------- 1. MAPEO EVENTO -> CATEGORÍA
CREATE TABLE diario.mapeo_evento_categoria (
  tipo_catalogo diario.tipo_catalogo_enum NOT NULL DEFAULT 'BANCO_PALABRAS'
    CHECK (tipo_catalogo = 'BANCO_PALABRAS'),
  version_banco integer NOT NULL,
  evento_activacion diario.evento_activacion_enum NOT NULL,
  categoria diario.categoria_palabra_enum NOT NULL,
  fecha_creacion timestamp with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT mapeo_evento_categoria_pkey PRIMARY KEY (version_banco, evento_activacion),
  CONSTRAINT fk_mapeo_version FOREIGN KEY (tipo_catalogo, version_banco)
    REFERENCES diario.versiones_catalogo (tipo_catalogo, version)
);

CREATE FUNCTION diario.trg_mapeo_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION USING ERRCODE = 'DR005', MESSAGE = 'DIARIO_CATALOGO_INMUTABLE', DETAIL = 'El mapeo no se modifica: cree otra versión del banco';
  END IF;
  IF EXISTS (SELECT 1 FROM diario.versiones_catalogo v
              WHERE v.tipo_catalogo = NEW.tipo_catalogo AND v.version = NEW.version_banco AND v.vigente) THEN
    RAISE EXCEPTION USING ERRCODE = 'DR005', MESSAGE = 'DIARIO_CATALOGO_INMUTABLE', DETAIL = 'No se agrega mapeo a una versión vigente';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_mapeo_guard BEFORE INSERT OR UPDATE OR DELETE ON diario.mapeo_evento_categoria
  FOR EACH ROW EXECUTE FUNCTION diario.trg_mapeo_guard();
CREATE TRIGGER trg_mapeo_no_truncate BEFORE TRUNCATE ON diario.mapeo_evento_categoria
  FOR EACH STATEMENT EXECUTE FUNCTION diario.trg_bloquear_truncate();

-- Carga la tabla de mapeo definida en RF-49 para una versión (aún no vigente) del banco.
CREATE FUNCTION diario.cargar_mapeo_por_defecto(p_version_banco integer) RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE v_n integer;
BEGIN
  INSERT INTO diario.mapeo_evento_categoria (version_banco, evento_activacion, categoria) VALUES
    (p_version_banco, 'CONSUMO_REPORTADO',    'MANEJO_RECAIDAS_AUTOCOMPASION'),
    (p_version_banco, 'SESION_COMPLETADA',    'REFLEXION_APRENDIZAJES'),
    (p_version_banco, 'NUEVA_UNIDAD_TEMPORAL','METAS_MOTIVACION'),
    (p_version_banco, 'INACTIVIDAD_3_DIAS',   'RECONEXION_BENEFICIOS')
  ON CONFLICT DO NOTHING;
  SELECT count(*)::integer INTO v_n FROM diario.mapeo_evento_categoria m WHERE m.version_banco = p_version_banco;
  RETURN v_n;
END $$;

-- La activación de un banco exige mapeo completo (un registro por evento).
CREATE OR REPLACE FUNCTION diario.trg_version_catalogo_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION USING ERRCODE = 'DR005', MESSAGE = 'DIARIO_CATALOGO_INMUTABLE', DETAIL = 'Las versiones no se eliminan';
  ELSIF TG_OP = 'INSERT' THEN
    IF NEW.vigente THEN
      RAISE EXCEPTION USING ERRCODE = 'DR005', MESSAGE = 'DIARIO_CATALOGO_INMUTABLE',
        DETAIL = 'Cree la versión no vigente y actívela con diario.activar_version_catalogo()';
    END IF;
    RETURN NEW;
  END IF;
  IF (to_jsonb(NEW) - 'vigente' - 'fecha_vigencia_desde') <> (to_jsonb(OLD) - 'vigente' - 'fecha_vigencia_desde') THEN
    RAISE EXCEPTION USING ERRCODE = 'DR005', MESSAGE = 'DIARIO_CATALOGO_INMUTABLE', DETAIL = 'Solo cambia la vigencia';
  END IF;
  IF NEW.vigente AND NOT OLD.vigente THEN
    IF NEW.tipo_catalogo = 'ESTADO_EMOCIONAL' THEN
      IF (SELECT count(*) FROM diario.catalogo_estado_emocional e
           WHERE e.version_catalogo = NEW.version AND e.activo AND e.codigo_estado IN ('NEUTRO', 'NO_SEGURO')) < 2 THEN
        RAISE EXCEPTION USING ERRCODE = 'DR006', MESSAGE = 'DIARIO_CATALOGO_INCOMPLETO', DETAIL = 'Faltan NEUTRO y/o NO_SEGURO';
      END IF;
    ELSIF EXISTS (SELECT 1 FROM unnest(enum_range(NULL::diario.categoria_palabra_enum)) AS cat
                   WHERE (SELECT count(*) FROM diario.banco_palabras b
                           WHERE b.version_banco = NEW.version AND b.categoria = cat AND b.activo)
                         < diario.parametro_entero('nube_min_palabras')) THEN
      RAISE EXCEPTION USING ERRCODE = 'DR006', MESSAGE = 'DIARIO_CATALOGO_INCOMPLETO',
        DETAIL = 'Cada categoría requiere el mínimo de palabras activas';
    ELSIF (SELECT count(*) FROM diario.mapeo_evento_categoria m WHERE m.version_banco = NEW.version)
          < (SELECT count(*) FROM unnest(enum_range(NULL::diario.evento_activacion_enum))) THEN
      RAISE EXCEPTION USING ERRCODE = 'DR006', MESSAGE = 'DIARIO_CATALOGO_INCOMPLETO',
        DETAIL = 'Mapeo evento->categoria incompleto (use diario.cargar_mapeo_por_defecto)';
    END IF;
  END IF;
  RETURN NEW;
END $$;

-- ----------------------------------------------------------------------------- 3. PESO OPCIONAL POR PALABRA
-- NULL en todas = el front usa tamaños aleatorios (opción a). Con valores = tamaño por relevancia
-- definida por psicología (opción b). 1 = menor relevancia, 5 = mayor.
ALTER TABLE diario.banco_palabras ADD COLUMN peso smallint CHECK (peso BETWEEN 1 AND 5);

CREATE OR REPLACE VIEW diario.vw_banco_palabras_vigente AS
SELECT b.categoria, b.palabra, b.version_banco, b.peso
  FROM diario.banco_palabras b
  JOIN diario.versiones_catalogo v ON v.tipo_catalogo = b.tipo_catalogo AND v.version = b.version_banco
 WHERE v.vigente AND b.activo;

-- ----------------------------------------------------------------------------- 2/4. SUGERENCIAS
ALTER TABLE diario.sugerencias_registro
  ADD COLUMN palabras_mostradas jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(palabras_mostradas) = 'array');
ALTER TABLE diario.sugerencias_registro ALTER COLUMN palabras_mostradas DROP DEFAULT;

ALTER TABLE diario.sugerencias_registro DROP CONSTRAINT ck_sugerencia_estado;
ALTER TABLE diario.sugerencias_registro ADD CONSTRAINT ck_sugerencia_estado CHECK (
  (estado = 'MOSTRADA' AND fecha_respuesta IS NULL AND palabras_seleccionadas IS NULL AND id_entrada_resultante IS NULL)
  OR (estado = 'ACEPTADA' AND fecha_respuesta IS NOT NULL AND palabras_seleccionadas IS NOT NULL
      AND cardinality(palabras_seleccionadas) >= 1)
  OR (estado IN ('IGNORADA', 'EXPIRADA') AND fecha_respuesta IS NOT NULL AND palabras_seleccionadas IS NULL
      AND id_entrada_resultante IS NULL));

-- A lo sumo una sugerencia pendiente por usuario.
CREATE UNIQUE INDEX uq_sugerencia_pendiente_usuario ON diario.sugerencias_registro (id_usuario) WHERE estado = 'MOSTRADA';

CREATE FUNCTION diario.trg_sugerencia_antes_insert() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_version integer;
  v_categoria diario.categoria_palabra_enum;
  v_n integer := jsonb_array_length(NEW.palabras_mostradas);
BEGIN
  IF NEW.estado <> 'MOSTRADA' THEN
    RAISE EXCEPTION USING ERRCODE = 'DR009', MESSAGE = 'DIARIO_SUGERENCIA_INVALIDA', DETAIL = 'Toda sugerencia nace MOSTRADA';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM usuario.usuarios u WHERE u.id_usuario = NEW.id_usuario
                    AND u.rol::text = 'ESTUDIANTE' AND u.estado_cuenta::text = 'ACTIVA')
     OR NOT diario.consentimiento_vigente(NEW.id_usuario) THEN
    RAISE EXCEPTION USING ERRCODE = 'DR001', MESSAGE = 'DIARIO_CONSENTIMIENTO_NO_VIGENTE';
  END IF;
  SELECT v.version INTO v_version FROM diario.versiones_catalogo v WHERE v.tipo_catalogo = 'BANCO_PALABRAS' AND v.vigente;
  SELECT m.categoria INTO v_categoria FROM diario.mapeo_evento_categoria m
   WHERE m.version_banco = v_version AND m.evento_activacion = NEW.evento_activacion;
  IF v_version IS NULL OR v_categoria IS DISTINCT FROM NEW.categoria THEN
    RAISE EXCEPTION USING ERRCODE = 'DR009', MESSAGE = 'DIARIO_SUGERENCIA_INVALIDA', DETAIL = 'La categoria no corresponde al mapeo vigente';
  END IF;
  IF v_n < diario.parametro_entero('nube_min_palabras') OR v_n > diario.parametro_entero('nube_max_palabras') THEN
    RAISE EXCEPTION USING ERRCODE = 'DR009', MESSAGE = 'DIARIO_SUGERENCIA_INVALIDA', DETAIL = format('palabras_mostradas=%s fuera de rango', v_n);
  END IF;
  IF (SELECT count(DISTINCT e.value ->> 'palabra') FROM jsonb_array_elements(NEW.palabras_mostradas) e) <> v_n
     OR EXISTS (SELECT 1 FROM jsonb_array_elements(NEW.palabras_mostradas) e
                 WHERE NOT EXISTS (SELECT 1 FROM diario.banco_palabras b
                                    WHERE b.version_banco = v_version AND b.categoria = NEW.categoria
                                      AND b.activo AND b.palabra = e.value ->> 'palabra')) THEN
    RAISE EXCEPTION USING ERRCODE = 'DR009', MESSAGE = 'DIARIO_SUGERENCIA_INVALIDA', DETAIL = 'Las palabras mostradas no provienen del banco vigente';
  END IF;
  NEW.fecha_mostrada := clock_timestamp();
  RETURN NEW;
END $$;
CREATE TRIGGER trg_sugerencia_antes_insert BEFORE INSERT ON diario.sugerencias_registro
  FOR EACH ROW EXECUTE FUNCTION diario.trg_sugerencia_antes_insert();

CREATE OR REPLACE FUNCTION diario.trg_sugerencia_transicion() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_dueno uuid;
BEGIN
  -- Única modificación permitida sobre una ACEPTADA: vincular su entrada resultante.
  IF OLD.estado = 'ACEPTADA' AND OLD.id_entrada_resultante IS NULL AND NEW.id_entrada_resultante IS NOT NULL
     AND (to_jsonb(NEW) - 'id_entrada_resultante') = (to_jsonb(OLD) - 'id_entrada_resultante') THEN
    SELECT e.id_usuario INTO v_dueno FROM diario.entradas e WHERE e.id_entrada = NEW.id_entrada_resultante;
    IF v_dueno IS DISTINCT FROM NEW.id_usuario THEN
      RAISE EXCEPTION USING ERRCODE = 'DR009', MESSAGE = 'DIARIO_SUGERENCIA_INVALIDA', DETAIL = 'La entrada no pertenece al usuario';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.estado <> 'MOSTRADA' OR NEW.estado = 'MOSTRADA'
     OR (to_jsonb(NEW) - 'estado' - 'palabras_seleccionadas' - 'fecha_respuesta')
        <> (to_jsonb(OLD) - 'estado' - 'palabras_seleccionadas' - 'fecha_respuesta') THEN
    RAISE EXCEPTION USING ERRCODE = 'DR009', MESSAGE = 'DIARIO_SUGERENCIA_INVALIDA', DETAIL = format('%s -> %s', OLD.estado, NEW.estado);
  END IF;
  IF NEW.estado = 'EXPIRADA' AND COALESCE(current_setting('diario.expirando', true), '') <> 'on' THEN
    RAISE EXCEPTION USING ERRCODE = 'DR009', MESSAGE = 'DIARIO_SUGERENCIA_INVALIDA', DETAIL = 'EXPIRADA solo la asigna generar_sugerencia()';
  END IF;
  IF NEW.estado = 'ACEPTADA' THEN
    IF cardinality(NEW.palabras_seleccionadas) > diario.parametro_entero('nube_max_seleccion') THEN
      RAISE EXCEPTION USING ERRCODE = 'DR009', MESSAGE = 'DIARIO_SUGERENCIA_INVALIDA', DETAIL = 'Excede el maximo de palabras seleccionables';
    END IF;
    IF (SELECT count(DISTINCT s) FROM unnest(NEW.palabras_seleccionadas) s) <> cardinality(NEW.palabras_seleccionadas)
       OR EXISTS (SELECT 1 FROM unnest(NEW.palabras_seleccionadas) s
                   WHERE s NOT IN (SELECT e.value ->> 'palabra' FROM jsonb_array_elements(OLD.palabras_mostradas) e)) THEN
      RAISE EXCEPTION USING ERRCODE = 'DR009', MESSAGE = 'DIARIO_SUGERENCIA_INVALIDA', DETAIL = 'La seleccion debe ser un subconjunto sin repetidos de las palabras mostradas';
    END IF;
  END IF;
  NEW.fecha_respuesta := clock_timestamp();
  RETURN NEW;
END $$;

-- Reemplaza a obtener_palabras_nube: ahora las palabras se eligen Y se guardan en la misma operación.
DROP FUNCTION diario.obtener_palabras_nube(diario.categoria_palabra_enum);

-- Idempotente por (usuario, evento, clave_ocurrencia). Devuelve SIEMPRE una fila:
--   id_sugerencia NOT NULL  -> mostrar (nueva, o la misma pendiente si se repite la llamada)
--   id_sugerencia NULL      -> no mostrar; motivo_omision explica por qué (el backend lo registra en log, FA-1)
-- Motivos: SIN_CONSENTIMIENTO, OCURRENCIA_YA_RESPONDIDA, BANCO_NO_VIGENTE, SIN_MAPEO, BANCO_INSUFICIENTE, CONCURRENCIA
-- Al crear una nueva, la pendiente anterior del usuario pasa a EXPIRADA (se muestra solo la más reciente).
CREATE FUNCTION diario.generar_sugerencia(
  p_id_usuario uuid, p_evento diario.evento_activacion_enum, p_clave_ocurrencia text)
RETURNS TABLE (id_sugerencia uuid, evento_activacion diario.evento_activacion_enum, categoria diario.categoria_palabra_enum,
               palabras jsonb, max_seleccion integer, motivo_omision text)
LANGUAGE plpgsql VOLATILE AS $$
#variable_conflict use_column
DECLARE
  v_clave text := btrim(COALESCE(p_clave_ocurrencia, ''));
  v_min integer := diario.parametro_entero('nube_min_palabras');
  v_max integer := diario.parametro_entero('nube_max_palabras');
  v_sel integer := diario.parametro_entero('nube_max_seleccion');
  v_version integer;
  v_cat diario.categoria_palabra_enum;
  v_disp integer;
  v_tomar integer;
  v_palabras jsonb;
  v_id uuid;
  s diario.sugerencias_registro%ROWTYPE;
BEGIN
  IF v_clave = '' THEN
    RAISE EXCEPTION USING ERRCODE = 'DR010', MESSAGE = 'DIARIO_CONSULTA_INVALIDA', DETAIL = 'clave_ocurrencia vacia';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM usuario.usuarios u WHERE u.id_usuario = p_id_usuario
                    AND u.rol::text = 'ESTUDIANTE' AND u.estado_cuenta::text = 'ACTIVA')
     OR NOT diario.consentimiento_vigente(p_id_usuario) THEN
    RETURN QUERY SELECT NULL::uuid, p_evento, NULL::diario.categoria_palabra_enum, NULL::jsonb, v_sel, 'SIN_CONSENTIMIENTO'::text;
    RETURN;
  END IF;

  SELECT * INTO s FROM diario.sugerencias_registro r
   WHERE r.id_usuario = p_id_usuario AND r.evento_activacion = p_evento AND r.clave_ocurrencia = v_clave;
  IF FOUND THEN
    IF s.estado = 'MOSTRADA' THEN
      RETURN QUERY SELECT s.id_sugerencia, s.evento_activacion, s.categoria, s.palabras_mostradas, v_sel, NULL::text;
    ELSE
      RETURN QUERY SELECT NULL::uuid, p_evento, s.categoria, NULL::jsonb, v_sel, 'OCURRENCIA_YA_RESPONDIDA'::text;
    END IF;
    RETURN;
  END IF;

  SELECT v.version INTO v_version FROM diario.versiones_catalogo v WHERE v.tipo_catalogo = 'BANCO_PALABRAS' AND v.vigente;
  IF v_version IS NULL THEN
    RETURN QUERY SELECT NULL::uuid, p_evento, NULL::diario.categoria_palabra_enum, NULL::jsonb, v_sel, 'BANCO_NO_VIGENTE'::text;
    RETURN;
  END IF;
  SELECT m.categoria INTO v_cat FROM diario.mapeo_evento_categoria m
   WHERE m.version_banco = v_version AND m.evento_activacion = p_evento;
  IF v_cat IS NULL THEN
    RETURN QUERY SELECT NULL::uuid, p_evento, NULL::diario.categoria_palabra_enum, NULL::jsonb, v_sel, 'SIN_MAPEO'::text;
    RETURN;
  END IF;
  SELECT count(*)::integer INTO v_disp FROM diario.banco_palabras b
   WHERE b.version_banco = v_version AND b.categoria = v_cat AND b.activo;
  IF v_disp < v_min THEN
    RETURN QUERY SELECT NULL::uuid, p_evento, v_cat, NULL::jsonb, v_sel, 'BANCO_INSUFICIENTE'::text;
    RETURN;
  END IF;

  v_tomar := v_min + floor(random() * (LEAST(v_max, v_disp) - v_min + 1))::integer;
  SELECT jsonb_agg(jsonb_build_object('palabra', q.palabra, 'peso', q.peso)) INTO v_palabras
    FROM (SELECT b.palabra, b.peso FROM diario.banco_palabras b
           WHERE b.version_banco = v_version AND b.categoria = v_cat AND b.activo
           ORDER BY random() LIMIT v_tomar) q;

  PERFORM set_config('diario.expirando', 'on', true);
  UPDATE diario.sugerencias_registro r SET estado = 'EXPIRADA'
   WHERE r.id_usuario = p_id_usuario AND r.estado = 'MOSTRADA';
  PERFORM set_config('diario.expirando', 'off', true);

  INSERT INTO diario.sugerencias_registro (id_usuario, evento_activacion, categoria, clave_ocurrencia, palabras_mostradas)
  VALUES (p_id_usuario, p_evento, v_cat, v_clave, v_palabras)
  ON CONFLICT DO NOTHING
  RETURNING diario.sugerencias_registro.id_sugerencia INTO v_id;

  IF v_id IS NOT NULL THEN
    RETURN QUERY SELECT v_id, p_evento, v_cat, v_palabras, v_sel, NULL::text;
    RETURN;
  END IF;

  -- Carrera con otra transacción: devolver lo que ganó, si corresponde a esta ocurrencia.
  SELECT * INTO s FROM diario.sugerencias_registro r
   WHERE r.id_usuario = p_id_usuario AND r.evento_activacion = p_evento AND r.clave_ocurrencia = v_clave;
  IF FOUND AND s.estado = 'MOSTRADA' THEN
    RETURN QUERY SELECT s.id_sugerencia, s.evento_activacion, s.categoria, s.palabras_mostradas, v_sel, NULL::text;
  ELSE
    RETURN QUERY SELECT NULL::uuid, p_evento, v_cat, NULL::jsonb, v_sel, 'CONCURRENCIA'::text;
  END IF;
END $$;

-- La sugerencia pendiente del usuario, con las mismas palabras (estable ante recargas).
CREATE FUNCTION diario.obtener_sugerencia_pendiente(p_id_usuario uuid)
RETURNS TABLE (id_sugerencia uuid, evento_activacion diario.evento_activacion_enum, categoria diario.categoria_palabra_enum,
               palabras jsonb, max_seleccion integer)
LANGUAGE sql STABLE AS $$
  SELECT r.id_sugerencia, r.evento_activacion, r.categoria, r.palabras_mostradas,
         diario.parametro_entero('nube_max_seleccion')
    FROM diario.sugerencias_registro r
   WHERE r.id_usuario = p_id_usuario AND r.estado = 'MOSTRADA' AND diario.consentimiento_vigente(p_id_usuario)
   ORDER BY r.fecha_mostrada DESC LIMIT 1
$$;

-- Respuesta del usuario; solo sobre sus propias sugerencias. DR012: no existe para ese usuario.
CREATE FUNCTION diario.responder_sugerencia(
  p_id_usuario uuid, p_id_sugerencia uuid, p_estado diario.estado_sugerencia_enum, p_palabras_seleccionadas text[] DEFAULT NULL)
RETURNS TABLE (id_sugerencia uuid, estado diario.estado_sugerencia_enum, fecha_respuesta timestamp with time zone)
LANGUAGE plpgsql AS $$
#variable_conflict use_column
DECLARE
  v_id uuid; v_estado diario.estado_sugerencia_enum; v_fecha timestamp with time zone;
BEGIN
  IF p_estado NOT IN ('ACEPTADA', 'IGNORADA') THEN
    RAISE EXCEPTION USING ERRCODE = 'DR009', MESSAGE = 'DIARIO_SUGERENCIA_INVALIDA', DETAIL = 'Solo ACEPTADA o IGNORADA';
  END IF;
  IF p_estado = 'ACEPTADA' AND COALESCE(cardinality(p_palabras_seleccionadas), 0) < 1 THEN
    RAISE EXCEPTION USING ERRCODE = 'DR009', MESSAGE = 'DIARIO_SUGERENCIA_INVALIDA', DETAIL = 'Debe seleccionar al menos una palabra';
  END IF;
  UPDATE diario.sugerencias_registro r
     SET estado = p_estado,
         palabras_seleccionadas = CASE WHEN p_estado = 'ACEPTADA' THEN p_palabras_seleccionadas ELSE NULL END
   WHERE r.id_sugerencia = p_id_sugerencia AND r.id_usuario = p_id_usuario AND r.estado = 'MOSTRADA'
  RETURNING r.id_sugerencia, r.estado, r.fecha_respuesta INTO v_id, v_estado, v_fecha;
  IF v_id IS NULL THEN
    IF NOT EXISTS (SELECT 1 FROM diario.sugerencias_registro r WHERE r.id_sugerencia = p_id_sugerencia AND r.id_usuario = p_id_usuario) THEN
      RAISE EXCEPTION USING ERRCODE = 'DR012', MESSAGE = 'DIARIO_SUGERENCIA_NO_ENCONTRADA';
    END IF;
    RAISE EXCEPTION USING ERRCODE = 'DR009', MESSAGE = 'DIARIO_SUGERENCIA_INVALIDA', DETAIL = 'Ya fue respondida o expiro';
  END IF;
  RETURN QUERY SELECT v_id, v_estado, v_fecha;
END $$;

-- ----------------------------------------------------------------------------- 5. INACTIVIDAD (sin job)
-- RF-49 restricción 5: se evalúa solo al login / reapertura. Base: última entrada; si nunca escribió,
-- inicio del cronograma más reciente del usuario. La clave identifica el episodio (una sugerencia por episodio).
CREATE FUNCTION diario.detectar_inactividad(p_id_usuario uuid, p_ahora timestamp with time zone DEFAULT clock_timestamp())
RETURNS TABLE (inactivo boolean, dias_inactivo integer, clave_ocurrencia text)
LANGUAGE plpgsql STABLE AS $$
#variable_conflict use_column
DECLARE
  v_hoy date := (p_ahora AT TIME ZONE 'America/Bogota')::date;
  v_umbral integer := diario.parametro_entero('dias_inactividad_sugerencia');
  v_base date;
  v_clave text;
BEGIN
  SELECT max(e.fecha_local) INTO v_base FROM diario.entradas e
   WHERE e.id_usuario = p_id_usuario AND e.fecha_hora_registro <= p_ahora;
  IF v_base IS NOT NULL THEN
    v_clave := 'ULTIMA_ENTRADA:' || v_base::text;
  ELSE
    SELECT (max(cu.fecha_inicio_usuario) AT TIME ZONE 'America/Bogota')::date INTO v_base
      FROM cronograma.cronogramas_usuario cu WHERE cu.id_usuario = p_id_usuario;
    IF v_base IS NOT NULL THEN v_clave := 'INICIO_CRONOGRAMA:' || v_base::text; END IF;
  END IF;
  IF v_base IS NULL THEN
    RETURN QUERY SELECT false, 0, NULL::text;
  ELSE
    RETURN QUERY SELECT (v_hoy - v_base) >= v_umbral, GREATEST(v_hoy - v_base, 0), v_clave;
  END IF;
END $$;

-- ----------------------------------------------------------------------------- 6. MÉTRICAS PEREZOSAS
-- Recalcula si no hay métricas, si el cálculo es de un día anterior (Bogotá) o si hay entradas posteriores.
CREATE FUNCTION diario.obtener_metricas_actividad(p_id_usuario uuid, p_ahora timestamp with time zone DEFAULT clock_timestamp())
RETURNS TABLE (total_dias_activos integer, racha_activa integer, racha_maxima_historica integer,
               fecha_ultimo_dia_activo date, marca_temporal_calculo timestamp with time zone,
               calculo_completo boolean, version_metricas character varying)
LANGUAGE plpgsql VOLATILE AS $$
#variable_conflict use_column
DECLARE
  v_hoy date := (p_ahora AT TIME ZONE 'America/Bogota')::date;
  v_marca timestamp with time zone;
BEGIN
  SELECT m.marca_temporal_calculo INTO v_marca FROM diario.metricas_actividad_usuario m WHERE m.id_usuario = p_id_usuario;
  IF v_marca IS NULL
     OR (v_marca AT TIME ZONE 'America/Bogota')::date < v_hoy
     OR EXISTS (SELECT 1 FROM diario.entradas e WHERE e.id_usuario = p_id_usuario AND e.fecha_hora_registro > v_marca) THEN
    PERFORM diario.refrescar_metricas_actividad(p_id_usuario, p_ahora);
  END IF;
  RETURN QUERY
  SELECT m.total_dias_activos, m.racha_activa, m.racha_maxima_historica, m.fecha_ultimo_dia_activo,
         m.marca_temporal_calculo, m.calculo_completo, m.version_metricas
    FROM diario.metricas_actividad_usuario m WHERE m.id_usuario = p_id_usuario;
END $$;

-- ----------------------------------------------------------------------------- 7. REGISTRAR ENTRADA (+ vínculo con sugerencia)
DROP FUNCTION diario.registrar_entrada(uuid, text, character varying, smallint, boolean);
CREATE FUNCTION diario.registrar_entrada(
  p_id_usuario uuid, p_contenido_texto text, p_codigo_estado character varying,
  p_nivel_deseo_consumo smallint, p_deseo_no_seguro boolean DEFAULT false, p_id_sugerencia uuid DEFAULT NULL)
RETURNS TABLE (id_entrada uuid, fecha_hora_registro timestamp with time zone)
LANGUAGE plpgsql AS $$
#variable_conflict use_column
DECLARE
  v_version integer;
  v_id uuid := gen_random_uuid();
BEGIN
  SELECT v.version INTO v_version FROM diario.versiones_catalogo v
   WHERE v.tipo_catalogo = 'ESTADO_EMOCIONAL' AND v.vigente;
  IF v_version IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'DR006', MESSAGE = 'DIARIO_CATALOGO_INCOMPLETO', DETAIL = 'Sin versión vigente de estados emocionales';
  END IF;
  INSERT INTO diario.entradas (id_entrada, id_usuario, codigo_estado, version_catalogo_estado, nivel_deseo_consumo, deseo_no_seguro)
  VALUES (v_id, p_id_usuario, p_codigo_estado, v_version, p_nivel_deseo_consumo, COALESCE(p_deseo_no_seguro, false));
  INSERT INTO diario.entradas_contenido (id_entrada, contenido_texto) VALUES (v_id, p_contenido_texto);
  IF p_id_sugerencia IS NOT NULL THEN
    UPDATE diario.sugerencias_registro r SET id_entrada_resultante = v_id
     WHERE r.id_sugerencia = p_id_sugerencia AND r.id_usuario = p_id_usuario
       AND r.estado = 'ACEPTADA' AND r.id_entrada_resultante IS NULL;
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = 'DR009', MESSAGE = 'DIARIO_SUGERENCIA_INVALIDA',
        DETAIL = 'La sugerencia no existe, no fue aceptada o ya tiene una entrada';
    END IF;
  END IF;
  RETURN QUERY SELECT e.id_entrada, e.fecha_hora_registro FROM diario.entradas e WHERE e.id_entrada = v_id;
END $$;

-- ----------------------------------------------------------------------------- PERMISOS
ALTER DEFAULT PRIVILEGES IN SCHEMA diario REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA diario FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA diario FROM PUBLIC;

GRANT ALL ON ALL TABLES IN SCHEMA diario TO dba;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA diario TO dba;

GRANT SELECT ON diario.mapeo_evento_categoria TO dev_backend;
GRANT SELECT ON diario.vw_banco_palabras_vigente TO dev_backend;
GRANT EXECUTE ON FUNCTION
  diario.registrar_entrada(uuid, text, character varying, smallint, boolean, uuid),
  diario.generar_sugerencia(uuid, diario.evento_activacion_enum, text),
  diario.obtener_sugerencia_pendiente(uuid),
  diario.responder_sugerencia(uuid, uuid, diario.estado_sugerencia_enum, text[]),
  diario.detectar_inactividad(uuid, timestamp with time zone),
  diario.obtener_metricas_actividad(uuid, timestamp with time zone)
  TO dev_backend;
-- cargar_mapeo_por_defecto y activar_version_catalogo: solo dba.

COMMENT ON TABLE diario.mapeo_evento_categoria IS 'RF-49/156. Mapeo evento->categoria versionado con el banco; completo antes de activar.';
COMMENT ON COLUMN diario.sugerencias_registro.palabras_mostradas IS 'RF-49. [{"palabra","peso"}] fijadas al crear: la nube es estable ante recargas y valida la seleccion.';
COMMENT ON COLUMN diario.banco_palabras.peso IS 'RF-49 (RNF). 1..5 opcional; NULL = tamano visual aleatorio en el front.';

COMMIT;