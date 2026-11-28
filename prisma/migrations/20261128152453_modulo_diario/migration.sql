-- =============================================================================
-- BRISA · Esquema `diario` (M-02)
-- Depende de: usuario.usuarios, usuario.consentimientos, cronograma.unidades_temporales,
--             administrativo.seudonimos_participante (todos ya existentes).
-- Roles de BD esperados: dev_backend (aplicación), dba.
-- Requisito: BD con ctype UTF-8 no "C" (p. ej. en_US.UTF-8) para contar_palabras().
--
-- Códigos de error (SQLSTATE) que el backend debe mapear:
--   DR001 usuario sin consentimiento vigente / no habilitado   DR006 catálogo sin versión vigente o incumple mínimos
--   DR002 estado emocional inválido o no vigente                DR007 solicitud de supresión inválida
--   DR003 texto vacío o fuera del límite de palabras           DR008 entrada sin contenido (commit)
--   DR004 entrada inmutable (UPDATE/DELETE/TRUNCATE)           DR009 sugerencia: transición inválida
--   DR005 catálogo versionado: operación no permitida          DR010 parámetros de consulta inválidos
--   DR011 parámetro de configuración no definido
-- =============================================================================
BEGIN;

CREATE SCHEMA IF NOT EXISTS diario;

-- ----------------------------------------------------------------------------- 1. ENUMS
CREATE TYPE diario.tipo_catalogo_enum AS ENUM ('ESTADO_EMOCIONAL', 'BANCO_PALABRAS');
CREATE TYPE diario.categoria_palabra_enum AS ENUM
  ('MANEJO_RECAIDAS_AUTOCOMPASION', 'REFLEXION_APRENDIZAJES', 'METAS_MOTIVACION', 'RECONEXION_BENEFICIOS');
CREATE TYPE diario.evento_activacion_enum AS ENUM
  ('CONSUMO_REPORTADO', 'SESION_COMPLETADA', 'NUEVA_UNIDAD_TEMPORAL', 'INACTIVIDAD_3_DIAS');
CREATE TYPE diario.estado_sugerencia_enum AS ENUM ('MOSTRADA', 'ACEPTADA', 'IGNORADA');
CREATE TYPE diario.tipo_supresion_enum AS ENUM ('ANONIMIZACION', 'SUPRESION_TOTAL');
CREATE TYPE diario.estado_solicitud_supresion_enum AS ENUM
  ('REGISTRADA', 'VERIFICADA', 'EN_EJECUCION', 'EJECUTADA', 'RECHAZADA');
CREATE TYPE diario.tipo_evento_entrada_enum AS ENUM ('ENTRADA_REGISTRADA');
CREATE TYPE diario.tipo_evento_auditoria_enum AS ENUM
  ('INTENTO_UPDATE', 'INTENTO_DELETE', 'DISCREPANCIA_CONTEO', 'EXPOSICION_SEGUIMIENTO', 'SUPRESION_EJECUTADA');

-- ----------------------------------------------------------------------------- 2. TABLAS
-- Palabra = secuencia de caracteres alfanuméricos, con guion o apóstrofe interno (RF-45).
-- El cliente debe normalizar a NFC antes de contar y usar la misma regla (probar con vectores comunes).
CREATE FUNCTION diario.contar_palabras(p_texto text) RETURNS integer
LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT AS $fn$
  SELECT count(*)::integer FROM regexp_matches(p_texto, $re$[[:alnum:]]+(?:['’-][[:alnum:]]+)*$re$, 'g')
$fn$;

-- Configuración centralizada (RF-41, RF-45, RF-47, RF-49): ajustable sin tocar código.
CREATE TABLE diario.parametros (
  clave character varying NOT NULL CHECK (clave ~ '^[a-z][a-z0-9_]{1,59}$'),
  valor_entero integer NOT NULL CHECK (valor_entero > 0),
  descripcion text NOT NULL,
  fecha_actualizacion timestamp with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT parametros_pkey PRIMARY KEY (clave)
);

-- Versiones de catálogos de psicología (RF-155, RF-156). Se crean no vigentes y se activan con
-- diario.activar_version_catalogo().
CREATE TABLE diario.versiones_catalogo (
  tipo_catalogo diario.tipo_catalogo_enum NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  vigente boolean NOT NULL DEFAULT false,
  descripcion_cambio text NOT NULL CHECK (btrim(descripcion_cambio) <> ''),
  referencia_validacion character varying NOT NULL CHECK (btrim(referencia_validacion::text) <> ''),
  fecha_creacion timestamp with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
  fecha_vigencia_desde timestamp with time zone,
  CONSTRAINT versiones_catalogo_pkey PRIMARY KEY (tipo_catalogo, version),
  CONSTRAINT ck_version_vigente_fecha CHECK (NOT vigente OR fecha_vigencia_desde IS NOT NULL)
);
CREATE UNIQUE INDEX uq_version_catalogo_vigente ON diario.versiones_catalogo (tipo_catalogo) WHERE vigente;

-- Escala nominal de estados emocionales (RF-42 / RF-155).
CREATE TABLE diario.catalogo_estado_emocional (
  tipo_catalogo diario.tipo_catalogo_enum NOT NULL DEFAULT 'ESTADO_EMOCIONAL'
    CHECK (tipo_catalogo = 'ESTADO_EMOCIONAL'),
  version_catalogo integer NOT NULL,
  codigo_estado character varying NOT NULL CHECK (codigo_estado ~ '^[A-Z][A-Z0-9_]{1,39}$'),
  etiqueta character varying NOT NULL CHECK (btrim(etiqueta::text) <> ''),
  orden smallint NOT NULL CHECK (orden > 0),
  activo boolean NOT NULL DEFAULT true,
  fecha_creacion timestamp with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT catalogo_estado_emocional_pkey PRIMARY KEY (version_catalogo, codigo_estado),
  CONSTRAINT uq_estado_orden UNIQUE (version_catalogo, orden),
  CONSTRAINT fk_estado_version FOREIGN KEY (tipo_catalogo, version_catalogo)
    REFERENCES diario.versiones_catalogo (tipo_catalogo, version)
);

-- Banco de palabras de la nube de sugerencias (RF-49 / RF-156).
CREATE TABLE diario.banco_palabras (
  id_palabra uuid NOT NULL DEFAULT gen_random_uuid(),
  tipo_catalogo diario.tipo_catalogo_enum NOT NULL DEFAULT 'BANCO_PALABRAS'
    CHECK (tipo_catalogo = 'BANCO_PALABRAS'),
  version_banco integer NOT NULL,
  categoria diario.categoria_palabra_enum NOT NULL,
  -- Defensa mínima contra datos personales (RF-156): sin dígitos ni '@', máx. 40 caracteres.
  palabra character varying NOT NULL
    CHECK (btrim(palabra::text) <> '' AND length(palabra) <= 40 AND palabra !~ '[0-9@]'),
  activo boolean NOT NULL DEFAULT true,
  fecha_creacion timestamp with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT banco_palabras_pkey PRIMARY KEY (id_palabra),
  CONSTRAINT fk_palabra_version FOREIGN KEY (tipo_catalogo, version_banco)
    REFERENCES diario.versiones_catalogo (tipo_catalogo, version)
);
CREATE UNIQUE INDEX uq_banco_palabra ON diario.banco_palabras (version_banco, categoria, lower(btrim(palabra)));
CREATE INDEX ix_banco_palabras_activas ON diario.banco_palabras (version_banco, categoria) WHERE activo;

-- Parte estructurada de la entrada (RF-40, 42, 44, 103). El texto vive aparte (privacidad, RF-51/52/157).
CREATE TABLE diario.entradas (
  id_entrada uuid NOT NULL DEFAULT gen_random_uuid(),
  id_usuario uuid,                                   -- NULL solo si la entrada fue anonimizada (RF-157)
  codigo_estado character varying NOT NULL,
  version_catalogo_estado integer NOT NULL,
  nivel_deseo_consumo smallint,                      -- 1..5; NULL si deseo_no_seguro
  deseo_no_seguro boolean NOT NULL DEFAULT false,
  fecha_hora_registro timestamp with time zone NOT NULL DEFAULT now(),   -- el trigger la fuerza (RF-44)
  fecha_local date GENERATED ALWAYS AS ((fecha_hora_registro AT TIME ZONE 'America/Bogota')::date) STORED,
  anonimizada boolean NOT NULL DEFAULT false,
  fecha_anonimizacion timestamp with time zone,
  CONSTRAINT entradas_pkey PRIMARY KEY (id_entrada),
  CONSTRAINT fk_entrada_usuario FOREIGN KEY (id_usuario) REFERENCES usuario.usuarios (id_usuario),
  CONSTRAINT fk_entrada_estado FOREIGN KEY (version_catalogo_estado, codigo_estado)
    REFERENCES diario.catalogo_estado_emocional (version_catalogo, codigo_estado),
  CONSTRAINT ck_entrada_deseo CHECK (
    (deseo_no_seguro AND nivel_deseo_consumo IS NULL)
    OR (NOT deseo_no_seguro AND nivel_deseo_consumo IS NOT NULL AND nivel_deseo_consumo BETWEEN 1 AND 5)),
  CONSTRAINT ck_entrada_anonimizacion CHECK (
    (NOT anonimizada AND id_usuario IS NOT NULL AND fecha_anonimizacion IS NULL)
    OR (anonimizada AND id_usuario IS NULL AND fecha_anonimizacion IS NOT NULL))
);
CREATE INDEX ix_entradas_historial ON diario.entradas (id_usuario, fecha_hora_registro DESC, id_entrada DESC);
CREATE INDEX ix_entradas_dia ON diario.entradas (id_usuario, fecha_local);

-- Texto libre (RF-40, RF-45). conteo_palabras lo calcula la BD con contar_palabras().
CREATE TABLE diario.entradas_contenido (
  id_entrada uuid NOT NULL,
  contenido_texto text NOT NULL CHECK (btrim(contenido_texto) <> ''),
  conteo_palabras integer GENERATED ALWAYS AS (diario.contar_palabras(contenido_texto)) STORED,
  CONSTRAINT entradas_contenido_pkey PRIMARY KEY (id_entrada),
  CONSTRAINT fk_contenido_entrada FOREIGN KEY (id_entrada) REFERENCES diario.entradas (id_entrada),
  CONSTRAINT ck_contenido_palabras_min CHECK (conteo_palabras >= 1)
);

-- Outbox (mismo patrón que cronograma.eventos_contenido). Nunca incluye contenido_texto.
CREATE TABLE diario.eventos_entrada (
  id_evento bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  id_entrada uuid NOT NULL,
  id_usuario uuid NOT NULL,
  tipo_evento diario.tipo_evento_entrada_enum NOT NULL DEFAULT 'ENTRADA_REGISTRADA',
  fecha_evento timestamp with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
  version_evento character varying NOT NULL DEFAULT '1.0',
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object' AND payload <> '{}'::jsonb),
  procesado_en timestamp with time zone,
  intentos integer NOT NULL DEFAULT 0 CHECK (intentos >= 0),
  ultimo_error character varying,
  CONSTRAINT eventos_entrada_pkey PRIMARY KEY (id_evento),
  CONSTRAINT fk_evento_entrada FOREIGN KEY (id_entrada) REFERENCES diario.entradas (id_entrada),
  CONSTRAINT fk_evento_entrada_usuario FOREIGN KEY (id_usuario) REFERENCES usuario.usuarios (id_usuario)
);
CREATE INDEX ix_eventos_entrada_pendientes ON diario.eventos_entrada (id_evento) WHERE procesado_en IS NULL;

-- Interacción con la nube de palabras (RF-49). Una fila por ocurrencia del evento (sin reintentos).
-- clave_ocurrencia: id de sesión de chat / de interacción de consumo / de unidad temporal / fecha del
-- episodio de inactividad, según evento_activacion.
CREATE TABLE diario.sugerencias_registro (
  id_sugerencia uuid NOT NULL DEFAULT gen_random_uuid(),
  id_usuario uuid NOT NULL,
  evento_activacion diario.evento_activacion_enum NOT NULL,
  categoria diario.categoria_palabra_enum NOT NULL,
  clave_ocurrencia character varying NOT NULL CHECK (btrim(clave_ocurrencia::text) <> ''),
  estado diario.estado_sugerencia_enum NOT NULL DEFAULT 'MOSTRADA',
  palabras_seleccionadas text[],
  id_entrada_resultante uuid,
  fecha_mostrada timestamp with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
  fecha_respuesta timestamp with time zone,
  CONSTRAINT sugerencias_registro_pkey PRIMARY KEY (id_sugerencia),
  CONSTRAINT uq_sugerencia_ocurrencia UNIQUE (id_usuario, evento_activacion, clave_ocurrencia),
  CONSTRAINT fk_sugerencia_usuario FOREIGN KEY (id_usuario) REFERENCES usuario.usuarios (id_usuario),
  CONSTRAINT fk_sugerencia_entrada FOREIGN KEY (id_entrada_resultante) REFERENCES diario.entradas (id_entrada),
  CONSTRAINT ck_sugerencia_estado CHECK (
    (estado = 'MOSTRADA' AND fecha_respuesta IS NULL AND palabras_seleccionadas IS NULL AND id_entrada_resultante IS NULL)
    OR (estado = 'ACEPTADA' AND fecha_respuesta IS NOT NULL AND palabras_seleccionadas IS NOT NULL
        AND cardinality(palabras_seleccionadas) >= 1)
    OR (estado = 'IGNORADA' AND fecha_respuesta IS NOT NULL AND palabras_seleccionadas IS NULL
        AND id_entrada_resultante IS NULL))
);
CREATE INDEX ix_sugerencias_usuario ON diario.sugerencias_registro (id_usuario, fecha_mostrada DESC);

-- Métricas de actividad (RF-50). Las escribe el worker que consume eventos_entrada.
CREATE TABLE diario.metricas_actividad_usuario (
  id_usuario uuid NOT NULL,
  total_dias_activos integer NOT NULL DEFAULT 0 CHECK (total_dias_activos >= 0),
  racha_activa integer NOT NULL DEFAULT 0 CHECK (racha_activa >= 0),
  racha_maxima_historica integer NOT NULL DEFAULT 0 CHECK (racha_maxima_historica >= 0),
  fecha_ultimo_dia_activo date,
  marca_temporal_calculo timestamp with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
  calculo_completo boolean NOT NULL DEFAULT true,
  version_metricas character varying NOT NULL DEFAULT 'M02_DIARIO_v1.0',
  CONSTRAINT metricas_actividad_usuario_pkey PRIMARY KEY (id_usuario),
  CONSTRAINT fk_metricas_usuario FOREIGN KEY (id_usuario) REFERENCES usuario.usuarios (id_usuario),
  CONSTRAINT ck_racha_maxima CHECK (racha_maxima_historica >= racha_activa),
  CONSTRAINT ck_racha_vs_total CHECK (racha_maxima_historica <= total_dias_activos)
);

CREATE TABLE diario.metricas_actividad_semanal (
  id_usuario uuid NOT NULL,
  id_unidad_temporal uuid NOT NULL,
  frecuencia_uso_semanal smallint NOT NULL CHECK (frecuencia_uso_semanal BETWEEN 0 AND 7),
  porcentaje_cumplimiento_minimo numeric(4,1) CHECK (porcentaje_cumplimiento_minimo BETWEEN 0 AND 100),
  porcentaje_cumplimiento_optimo numeric(4,1) CHECK (porcentaje_cumplimiento_optimo BETWEEN 0 AND 100),
  marca_temporal_calculo timestamp with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT metricas_actividad_semanal_pkey PRIMARY KEY (id_usuario, id_unidad_temporal),
  CONSTRAINT fk_metricas_sem_usuario FOREIGN KEY (id_usuario) REFERENCES usuario.usuarios (id_usuario),
  CONSTRAINT fk_metricas_sem_unidad FOREIGN KEY (id_unidad_temporal)
    REFERENCES cronograma.unidades_temporales (id_unidad_temporal)
);

-- Bitácora interna del módulo (RF-45, RF-46, RF-51). Solo inserción.
CREATE TABLE diario.auditoria_entradas (
  id_auditoria bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  tipo_evento diario.tipo_evento_auditoria_enum NOT NULL,
  id_entrada uuid,
  id_usuario uuid,
  id_actor uuid,
  rol_actor character varying,
  detalle jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(detalle) = 'object'),
  fecha_evento timestamp with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
  id_transaccion bigint NOT NULL DEFAULT txid_current(),
  CONSTRAINT auditoria_entradas_pkey PRIMARY KEY (id_auditoria)
);
CREATE INDEX ix_auditoria_entradas_usuario ON diario.auditoria_entradas (id_usuario, fecha_evento DESC);
CREATE INDEX ix_auditoria_entradas_tipo ON diario.auditoria_entradas (tipo_evento, fecha_evento DESC);

-- Solicitudes de supresión (RF-157). Sin FK a usuarios: el seudónimo se destruye al ejecutar.
CREATE TABLE diario.solicitudes_supresion (
  id_solicitud uuid NOT NULL DEFAULT gen_random_uuid(),
  codigo_participante character varying NOT NULL CHECK (btrim(codigo_participante::text) <> ''),
  tipo_supresion diario.tipo_supresion_enum NOT NULL DEFAULT 'ANONIMIZACION',
  estado diario.estado_solicitud_supresion_enum NOT NULL DEFAULT 'REGISTRADA',
  referencia_canal character varying NOT NULL CHECK (btrim(referencia_canal::text) <> ''),
  fecha_solicitud date NOT NULL,
  fecha_registro timestamp with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
  fecha_verificacion timestamp with time zone,
  fecha_ejecucion timestamp with time zone,
  ejecutado_por character varying,
  entradas_afectadas integer CHECK (entradas_afectadas >= 0),
  motivo_rechazo text,
  CONSTRAINT solicitudes_supresion_pkey PRIMARY KEY (id_solicitud),
  CONSTRAINT ck_solicitud_verificacion CHECK (estado = 'REGISTRADA' OR estado = 'RECHAZADA' OR fecha_verificacion IS NOT NULL),
  CONSTRAINT ck_solicitud_ejecucion CHECK (
    (estado = 'EJECUTADA') = (fecha_ejecucion IS NOT NULL AND ejecutado_por IS NOT NULL AND entradas_afectadas IS NOT NULL)),
  CONSTRAINT ck_solicitud_rechazo CHECK ((estado = 'RECHAZADA') = (motivo_rechazo IS NOT NULL AND btrim(motivo_rechazo) <> ''))
);
CREATE UNIQUE INDEX uq_solicitud_abierta ON diario.solicitudes_supresion (codigo_participante)
  WHERE estado IN ('REGISTRADA', 'VERIFICADA', 'EN_EJECUCION');

-- ----------------------------------------------------------------------------- 3. FUNCIONES DE APOYO
CREATE FUNCTION diario.parametro_entero(p_clave text) RETURNS integer
LANGUAGE plpgsql STABLE AS $$
DECLARE v_valor integer;
BEGIN
  SELECT p.valor_entero INTO v_valor FROM diario.parametros p WHERE p.clave = p_clave;
  IF v_valor IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'DR011', MESSAGE = 'DIARIO_PARAMETRO_NO_DEFINIDO', DETAIL = p_clave;
  END IF;
  RETURN v_valor;
END $$;

CREATE FUNCTION diario.consentimiento_vigente(p_id_usuario uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT COALESCE((SELECT u.consentimiento_aceptado IS TRUE AND c.vigente IS TRUE
                     FROM usuario.usuarios u
                     LEFT JOIN usuario.consentimientos c ON c.id_consentimiento = u.id_consentimiento
                    WHERE u.id_usuario = p_id_usuario), false)
$$;

-- Verdadero solo mientras diario.ejecutar_supresion() corre en la transacción actual.
CREATE FUNCTION diario.supresion_autorizada() RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM diario.solicitudes_supresion s
                  WHERE s.estado = 'EN_EJECUCION'
                    AND s.id_solicitud::text = current_setting('diario.supresion_en_curso', true))
$$;

-- ----------------------------------------------------------------------------- 4. TRIGGERS
-- 4.1 entradas: validación al insertar y hora del servidor (RF-40, RF-42, RF-44, M-1)
CREATE FUNCTION diario.trg_entrada_antes_insert() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.anonimizada THEN
    RAISE EXCEPTION USING ERRCODE = 'DR004', MESSAGE = 'DIARIO_ENTRADA_INMUTABLE', DETAIL = 'No se insertan entradas anonimizadas';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM usuario.usuarios u WHERE u.id_usuario = NEW.id_usuario
                    AND u.rol::text = 'ESTUDIANTE' AND u.estado_cuenta::text = 'ACTIVA')
     OR NOT diario.consentimiento_vigente(NEW.id_usuario) THEN
    RAISE EXCEPTION USING ERRCODE = 'DR001', MESSAGE = 'DIARIO_CONSENTIMIENTO_NO_VIGENTE';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM diario.catalogo_estado_emocional e
                   JOIN diario.versiones_catalogo v ON v.tipo_catalogo = e.tipo_catalogo AND v.version = e.version_catalogo
                  WHERE e.version_catalogo = NEW.version_catalogo_estado AND e.codigo_estado = NEW.codigo_estado
                    AND e.activo AND v.vigente) THEN
    RAISE EXCEPTION USING ERRCODE = 'DR002', MESSAGE = 'DIARIO_ESTADO_EMOCIONAL_INVALIDO', DETAIL = NEW.codigo_estado;
  END IF;
  NEW.fecha_hora_registro := clock_timestamp();      -- nunca la hora enviada por el cliente
  RETURN NEW;
END $$;
CREATE TRIGGER trg_entrada_antes_insert BEFORE INSERT ON diario.entradas
  FOR EACH ROW EXECUTE FUNCTION diario.trg_entrada_antes_insert();

-- 4.2 entradas_contenido: texto no vacío y dentro del límite configurado (RF-45)
CREATE FUNCTION diario.trg_contenido_antes_insert() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_n integer := diario.contar_palabras(NEW.contenido_texto);
  v_max integer := diario.parametro_entero('limite_palabras');
BEGIN
  IF v_n < 1 OR v_n > v_max THEN
    RAISE EXCEPTION USING ERRCODE = 'DR003', MESSAGE = 'DIARIO_TEXTO_FUERA_DE_LIMITE',
      DETAIL = format('palabras=%s limite=%s', v_n, v_max);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_contenido_antes_insert BEFORE INSERT ON diario.entradas_contenido
  FOR EACH ROW EXECUTE FUNCTION diario.trg_contenido_antes_insert();

-- 4.3 Toda entrada debe tener contenido al confirmar la transacción (RF-40: registro atómico)
CREATE FUNCTION diario.trg_entrada_requiere_contenido() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT NEW.anonimizada AND NOT EXISTS (SELECT 1 FROM diario.entradas_contenido c WHERE c.id_entrada = NEW.id_entrada) THEN
    RAISE EXCEPTION USING ERRCODE = 'DR008', MESSAGE = 'DIARIO_ENTRADA_SIN_CONTENIDO', DETAIL = NEW.id_entrada::text;
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER trg_entrada_requiere_contenido AFTER INSERT ON diario.entradas
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION diario.trg_entrada_requiere_contenido();

-- 4.4 Outbox: se emite un evento por entrada (sin texto) para recalcular métricas y notificar a M-05
CREATE FUNCTION diario.trg_entrada_emitir_evento() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO diario.eventos_entrada (id_entrada, id_usuario, payload)
  VALUES (NEW.id_entrada, NEW.id_usuario,
          jsonb_build_object('id_entrada', NEW.id_entrada, 'id_usuario', NEW.id_usuario,
                             'fecha_hora_registro', NEW.fecha_hora_registro, 'fecha_local', NEW.fecha_local));
  RETURN NULL;
END $$;
CREATE TRIGGER trg_entrada_emitir_evento AFTER INSERT ON diario.entradas
  FOR EACH ROW EXECUTE FUNCTION diario.trg_entrada_emitir_evento();

-- 4.5 Inmutabilidad (RF-46). Única excepción: diario.ejecutar_supresion() (RF-157).
CREATE FUNCTION diario.trg_entrada_inmutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF diario.supresion_autorizada() THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    IF NEW.anonimizada AND NEW.id_usuario IS NULL
       -- fecha_local (columna generada) aún no está calculada en NEW durante un BEFORE trigger
       AND (to_jsonb(NEW) - 'id_usuario' - 'anonimizada' - 'fecha_anonimizacion' - 'fecha_local')
         = (to_jsonb(OLD) - 'id_usuario' - 'anonimizada' - 'fecha_anonimizacion' - 'fecha_local') THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION USING ERRCODE = 'DR004', MESSAGE = 'DIARIO_ENTRADA_INMUTABLE', DETAIL = format('operacion=%s', TG_OP);
END $$;
CREATE TRIGGER trg_entrada_inmutable BEFORE UPDATE OR DELETE ON diario.entradas
  FOR EACH ROW EXECUTE FUNCTION diario.trg_entrada_inmutable();

CREATE FUNCTION diario.trg_contenido_inmutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND diario.supresion_autorizada() THEN RETURN OLD; END IF;
  RAISE EXCEPTION USING ERRCODE = 'DR004', MESSAGE = 'DIARIO_ENTRADA_INMUTABLE', DETAIL = format('operacion=%s', TG_OP);
END $$;
CREATE TRIGGER trg_contenido_inmutable BEFORE UPDATE OR DELETE ON diario.entradas_contenido
  FOR EACH ROW EXECUTE FUNCTION diario.trg_contenido_inmutable();

CREATE FUNCTION diario.trg_auditoria_inmutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- Bajo supresión solo se desvinculan id_usuario / id_actor (la auditoría no conserva datos personales).
  IF TG_OP = 'UPDATE' AND diario.supresion_autorizada()
     AND (to_jsonb(NEW) - 'id_usuario' - 'id_actor') = (to_jsonb(OLD) - 'id_usuario' - 'id_actor') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION USING ERRCODE = 'DR004', MESSAGE = 'DIARIO_AUDITORIA_INMUTABLE', DETAIL = format('operacion=%s', TG_OP);
END $$;
CREATE TRIGGER trg_auditoria_inmutable BEFORE UPDATE OR DELETE ON diario.auditoria_entradas
  FOR EACH ROW EXECUTE FUNCTION diario.trg_auditoria_inmutable();

CREATE FUNCTION diario.trg_bloquear_truncate() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION USING ERRCODE = 'DR004', MESSAGE = 'DIARIO_ENTRADA_INMUTABLE', DETAIL = 'TRUNCATE no permitido';
END $$;
CREATE TRIGGER trg_entradas_no_truncate BEFORE TRUNCATE ON diario.entradas
  FOR EACH STATEMENT EXECUTE FUNCTION diario.trg_bloquear_truncate();
CREATE TRIGGER trg_contenido_no_truncate BEFORE TRUNCATE ON diario.entradas_contenido
  FOR EACH STATEMENT EXECUTE FUNCTION diario.trg_bloquear_truncate();
CREATE TRIGGER trg_auditoria_no_truncate BEFORE TRUNCATE ON diario.auditoria_entradas
  FOR EACH STATEMENT EXECUTE FUNCTION diario.trg_bloquear_truncate();

-- 4.6 Catálogos versionados (RF-155/156): solo se desactivan valores; las versiones no se borran
CREATE FUNCTION diario.trg_version_catalogo_guard() RETURNS trigger LANGUAGE plpgsql AS $$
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
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_version_catalogo_guard BEFORE INSERT OR UPDATE OR DELETE ON diario.versiones_catalogo
  FOR EACH ROW EXECUTE FUNCTION diario.trg_version_catalogo_guard();

CREATE FUNCTION diario.trg_catalogo_estado_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION USING ERRCODE = 'DR005', MESSAGE = 'DIARIO_CATALOGO_INMUTABLE', DETAIL = 'Los valores no se eliminan: se desactivan';
  ELSIF TG_OP = 'INSERT' THEN
    IF EXISTS (SELECT 1 FROM diario.versiones_catalogo v
                WHERE v.tipo_catalogo = NEW.tipo_catalogo AND v.version = NEW.version_catalogo AND v.vigente) THEN
      RAISE EXCEPTION USING ERRCODE = 'DR005', MESSAGE = 'DIARIO_CATALOGO_INMUTABLE', DETAIL = 'No se agregan valores a una versión vigente';
    END IF;
    RETURN NEW;
  END IF;
  IF (to_jsonb(NEW) - 'activo') <> (to_jsonb(OLD) - 'activo') THEN
    RAISE EXCEPTION USING ERRCODE = 'DR005', MESSAGE = 'DIARIO_CATALOGO_INMUTABLE', DETAIL = 'Solo activo es modificable';
  END IF;
  IF OLD.activo AND NOT NEW.activo AND OLD.codigo_estado IN ('NEUTRO', 'NO_SEGURO')
     AND EXISTS (SELECT 1 FROM diario.versiones_catalogo v
                  WHERE v.tipo_catalogo = OLD.tipo_catalogo AND v.version = OLD.version_catalogo AND v.vigente) THEN
    RAISE EXCEPTION USING ERRCODE = 'DR006', MESSAGE = 'DIARIO_CATALOGO_INCOMPLETO', DETAIL = 'NEUTRO y NO_SEGURO deben permanecer activos';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_catalogo_estado_guard BEFORE INSERT OR UPDATE OR DELETE ON diario.catalogo_estado_emocional
  FOR EACH ROW EXECUTE FUNCTION diario.trg_catalogo_estado_guard();

CREATE FUNCTION diario.trg_banco_palabras_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION USING ERRCODE = 'DR005', MESSAGE = 'DIARIO_CATALOGO_INMUTABLE', DETAIL = 'Las palabras no se eliminan: se desactivan';
  ELSIF TG_OP = 'INSERT' THEN
    IF EXISTS (SELECT 1 FROM diario.versiones_catalogo v
                WHERE v.tipo_catalogo = NEW.tipo_catalogo AND v.version = NEW.version_banco AND v.vigente) THEN
      RAISE EXCEPTION USING ERRCODE = 'DR005', MESSAGE = 'DIARIO_CATALOGO_INMUTABLE', DETAIL = 'No se agregan palabras a una versión vigente';
    END IF;
    RETURN NEW;
  END IF;
  IF (to_jsonb(NEW) - 'activo') <> (to_jsonb(OLD) - 'activo') THEN
    RAISE EXCEPTION USING ERRCODE = 'DR005', MESSAGE = 'DIARIO_CATALOGO_INMUTABLE', DETAIL = 'Solo activo es modificable';
  END IF;
  IF OLD.activo AND NOT NEW.activo
     AND EXISTS (SELECT 1 FROM diario.versiones_catalogo v
                  WHERE v.tipo_catalogo = OLD.tipo_catalogo AND v.version = OLD.version_banco AND v.vigente)
     AND (SELECT count(*) FROM diario.banco_palabras b
           WHERE b.version_banco = OLD.version_banco AND b.categoria = OLD.categoria AND b.activo)
         <= diario.parametro_entero('nube_min_palabras') THEN
    RAISE EXCEPTION USING ERRCODE = 'DR006', MESSAGE = 'DIARIO_CATALOGO_INCOMPLETO', DETAIL = 'La categoría quedaría bajo el mínimo';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_banco_palabras_guard BEFORE INSERT OR UPDATE OR DELETE ON diario.banco_palabras
  FOR EACH ROW EXECUTE FUNCTION diario.trg_banco_palabras_guard();

-- 4.7 Sugerencias: MOSTRADA -> ACEPTADA | IGNORADA, una sola vez (RF-49)
CREATE FUNCTION diario.trg_sugerencia_transicion() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_dueno uuid;
BEGIN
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
  IF NEW.estado = 'ACEPTADA' AND cardinality(NEW.palabras_seleccionadas) > diario.parametro_entero('nube_max_seleccion') THEN
    RAISE EXCEPTION USING ERRCODE = 'DR009', MESSAGE = 'DIARIO_SUGERENCIA_INVALIDA', DETAIL = 'Excede el máximo de palabras seleccionables';
  END IF;
  NEW.fecha_respuesta := clock_timestamp();
  RETURN NEW;
END $$;
CREATE TRIGGER trg_sugerencia_transicion BEFORE UPDATE ON diario.sugerencias_registro
  FOR EACH ROW EXECUTE FUNCTION diario.trg_sugerencia_transicion();

-- 4.8 Parámetros
CREATE FUNCTION diario.trg_parametros_touch() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.fecha_actualizacion := CURRENT_TIMESTAMP;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_parametros_touch BEFORE UPDATE ON diario.parametros
  FOR EACH ROW EXECUTE FUNCTION diario.trg_parametros_touch();

-- ----------------------------------------------------------------------------- 5. VISTAS
CREATE VIEW diario.vw_estados_emocionales_vigentes AS
SELECT e.codigo_estado, e.etiqueta, e.orden, e.version_catalogo
  FROM diario.catalogo_estado_emocional e
  JOIN diario.versiones_catalogo v ON v.tipo_catalogo = e.tipo_catalogo AND v.version = e.version_catalogo
 WHERE v.vigente AND e.activo
 ORDER BY e.orden;

CREATE VIEW diario.vw_banco_palabras_vigente AS
SELECT b.categoria, b.palabra, b.version_banco
  FROM diario.banco_palabras b
  JOIN diario.versiones_catalogo v ON v.tipo_catalogo = b.tipo_catalogo AND v.version = b.version_banco
 WHERE v.vigente AND b.activo;

-- Lectura administrativa (M-8): seudonimizada y solo con consentimiento vigente (RF-48, RF-52).
-- No expone id_usuario. El backend debe auditar el acceso en administrativo.bitacora_auditoria
-- ANTES de devolver el contenido (RF-52) y filtrar siempre por codigo_participante.
CREATE VIEW diario.vw_entradas_administrativo WITH (security_barrier = true) AS
SELECT sp.codigo_participante, e.id_entrada, ce.etiqueta AS estado_emocional, e.codigo_estado,
       e.nivel_deseo_consumo, e.deseo_no_seguro, e.fecha_hora_registro, e.fecha_local,
       c.contenido_texto, c.conteo_palabras
  FROM diario.entradas e
  JOIN administrativo.seudonimos_participante sp ON sp.id_usuario = e.id_usuario
  JOIN diario.entradas_contenido c ON c.id_entrada = e.id_entrada
  JOIN diario.catalogo_estado_emocional ce
    ON ce.version_catalogo = e.version_catalogo_estado AND ce.codigo_estado = e.codigo_estado
 WHERE diario.consentimiento_vigente(e.id_usuario);

-- ----------------------------------------------------------------------------- 6. FUNCIONES DE NEGOCIO (puerto/adaptador desde NestJS)
CREATE FUNCTION diario.activar_version_catalogo(p_tipo diario.tipo_catalogo_enum, p_version integer) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM diario.versiones_catalogo v WHERE v.tipo_catalogo = p_tipo AND v.version = p_version) THEN
    RAISE EXCEPTION USING ERRCODE = 'DR006', MESSAGE = 'DIARIO_CATALOGO_INCOMPLETO', DETAIL = 'Versión inexistente';
  END IF;
  UPDATE diario.versiones_catalogo SET vigente = false
   WHERE tipo_catalogo = p_tipo AND vigente AND version <> p_version;
  UPDATE diario.versiones_catalogo SET vigente = true, fecha_vigencia_desde = clock_timestamp()
   WHERE tipo_catalogo = p_tipo AND version = p_version AND NOT vigente;
END $$;

-- RF-40: registro atómico de texto + estado + deseo de consumo (+ timestamp por trigger).
CREATE FUNCTION diario.registrar_entrada(
  p_id_usuario uuid, p_contenido_texto text, p_codigo_estado character varying,
  p_nivel_deseo_consumo smallint, p_deseo_no_seguro boolean DEFAULT false)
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
  RETURN QUERY SELECT e.id_entrada, e.fecha_hora_registro FROM diario.entradas e WHERE e.id_entrada = v_id;
END $$;

-- RF-47: historial propio, cronológico descendente, paginado y filtrable. No exige consentimiento
-- (el titular siempre puede leer lo suyo, RF-52). Fechas en hora de Colombia (UTC-5).
CREATE FUNCTION diario.listar_historial(
  p_id_usuario uuid, p_pagina integer DEFAULT 1, p_tamano integer DEFAULT NULL,
  p_fecha_inicio date DEFAULT NULL, p_fecha_fin date DEFAULT NULL,
  p_codigo_estado character varying DEFAULT NULL, p_nivel_deseo_consumo smallint DEFAULT NULL)
RETURNS TABLE (id_entrada uuid, contenido_texto text, conteo_palabras integer, codigo_estado character varying,
               etiqueta_estado character varying, nivel_deseo_consumo smallint, deseo_no_seguro boolean,
               fecha_hora_registro timestamp with time zone, total_entradas bigint)
LANGUAGE plpgsql STABLE AS $$
#variable_conflict use_column
DECLARE v_tam integer := COALESCE(p_tamano, diario.parametro_entero('tamano_pagina'));
BEGIN
  IF p_pagina IS NULL OR p_pagina < 1 OR v_tam < 1 OR v_tam > diario.parametro_entero('tamano_pagina_maximo')
     OR (p_fecha_inicio IS NOT NULL AND p_fecha_fin IS NOT NULL AND p_fecha_inicio > p_fecha_fin)
     OR (p_nivel_deseo_consumo IS NOT NULL AND p_nivel_deseo_consumo NOT BETWEEN 1 AND 5) THEN
    RAISE EXCEPTION USING ERRCODE = 'DR010', MESSAGE = 'DIARIO_CONSULTA_INVALIDA';
  END IF;
  IF p_codigo_estado IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM diario.catalogo_estado_emocional ce WHERE ce.codigo_estado = p_codigo_estado) THEN
    RAISE EXCEPTION USING ERRCODE = 'DR002', MESSAGE = 'DIARIO_ESTADO_EMOCIONAL_INVALIDO', DETAIL = p_codigo_estado;
  END IF;
  RETURN QUERY
  SELECT e.id_entrada, c.contenido_texto, c.conteo_palabras, e.codigo_estado, ce.etiqueta,
         e.nivel_deseo_consumo, e.deseo_no_seguro, e.fecha_hora_registro, count(*) OVER ()
    FROM diario.entradas e
    JOIN diario.entradas_contenido c ON c.id_entrada = e.id_entrada
    JOIN diario.catalogo_estado_emocional ce
      ON ce.version_catalogo = e.version_catalogo_estado AND ce.codigo_estado = e.codigo_estado
   WHERE e.id_usuario = p_id_usuario
     AND (p_fecha_inicio IS NULL OR e.fecha_local >= p_fecha_inicio)
     AND (p_fecha_fin IS NULL OR e.fecha_local <= p_fecha_fin)
     AND (p_codigo_estado IS NULL OR e.codigo_estado = p_codigo_estado)
     AND (p_nivel_deseo_consumo IS NULL OR e.nivel_deseo_consumo = p_nivel_deseo_consumo)
   ORDER BY e.fecha_hora_registro DESC, e.id_entrada DESC
   LIMIT v_tam OFFSET (p_pagina - 1) * v_tam;
END $$;

-- RF-51 (categoría datos estructurados): sin contenido_texto, orden ascendente, exige consentimiento.
CREATE FUNCTION diario.datos_para_seguimiento(p_id_usuario uuid, p_fecha_inicio date DEFAULT NULL, p_fecha_fin date DEFAULT NULL)
RETURNS TABLE (id_entrada uuid, codigo_estado character varying, nivel_deseo_consumo smallint,
               deseo_no_seguro boolean, fecha_hora_registro timestamp with time zone)
LANGUAGE plpgsql STABLE AS $$
#variable_conflict use_column
BEGIN
  IF NOT diario.consentimiento_vigente(p_id_usuario) THEN
    RAISE EXCEPTION USING ERRCODE = 'DR001', MESSAGE = 'DIARIO_CONSENTIMIENTO_NO_VIGENTE';
  END IF;
  IF p_fecha_inicio IS NOT NULL AND p_fecha_fin IS NOT NULL AND p_fecha_inicio > p_fecha_fin THEN
    RAISE EXCEPTION USING ERRCODE = 'DR010', MESSAGE = 'DIARIO_CONSULTA_INVALIDA';
  END IF;
  RETURN QUERY
  SELECT e.id_entrada, e.codigo_estado, e.nivel_deseo_consumo, e.deseo_no_seguro, e.fecha_hora_registro
    FROM diario.entradas e
   WHERE e.id_usuario = p_id_usuario
     AND (p_fecha_inicio IS NULL OR e.fecha_local >= p_fecha_inicio)
     AND (p_fecha_fin IS NULL OR e.fecha_local <= p_fecha_fin)
   ORDER BY e.fecha_hora_registro ASC, e.id_entrada ASC;
END $$;

-- RF-50/RF-51: índice de actividad binaria diaria (1 = hubo al menos una entrada ese día, UTC-5).
CREATE FUNCTION diario.indice_actividad_binaria(p_id_usuario uuid, p_fecha_inicio date, p_fecha_fin date)
RETURNS TABLE (fecha date, actividad smallint)
LANGUAGE sql STABLE AS $$
  SELECT d::date,
         (EXISTS (SELECT 1 FROM diario.entradas e WHERE e.id_usuario = p_id_usuario AND e.fecha_local = d::date))::integer::smallint
    FROM generate_series(p_fecha_inicio, p_fecha_fin, interval '1 day') AS d
$$;

-- RF-50: recalcula total de días activos y rachas. Reproducible: mismo conjunto de entradas + misma
-- p_fecha_calculo => mismos valores. Racha activa: cuenta hasta hoy o ayer (hoy aún no es un día completo).
CREATE FUNCTION diario.refrescar_metricas_actividad(p_id_usuario uuid, p_fecha_calculo timestamp with time zone DEFAULT clock_timestamp())
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  v_hoy date := (p_fecha_calculo AT TIME ZONE 'America/Bogota')::date;
  v_total integer; v_activa integer; v_max integer; v_ultimo date;
BEGIN
  WITH dias AS (
    SELECT DISTINCT e.fecha_local AS d FROM diario.entradas e
     WHERE e.id_usuario = p_id_usuario AND e.fecha_hora_registro <= p_fecha_calculo),
  g AS (SELECT d, d - (row_number() OVER (ORDER BY d))::integer AS grp FROM dias),
  r AS (SELECT max(d) AS fin, count(*)::integer AS n FROM g GROUP BY grp)
  SELECT COALESCE((SELECT sum(n) FROM r), 0)::integer,
         COALESCE((SELECT n FROM r WHERE fin >= v_hoy - 1 ORDER BY fin DESC LIMIT 1), 0),
         COALESCE((SELECT max(n) FROM r), 0),
         (SELECT max(fin) FROM r)
    INTO v_total, v_activa, v_max, v_ultimo;

  INSERT INTO diario.metricas_actividad_usuario AS m
         (id_usuario, total_dias_activos, racha_activa, racha_maxima_historica, fecha_ultimo_dia_activo, marca_temporal_calculo)
  VALUES (p_id_usuario, v_total, v_activa, v_max, v_ultimo, p_fecha_calculo)
  ON CONFLICT (id_usuario) DO UPDATE
     SET total_dias_activos = EXCLUDED.total_dias_activos, racha_activa = EXCLUDED.racha_activa,
         racha_maxima_historica = EXCLUDED.racha_maxima_historica,
         fecha_ultimo_dia_activo = EXCLUDED.fecha_ultimo_dia_activo,
         marca_temporal_calculo = EXCLUDED.marca_temporal_calculo, calculo_completo = true;
END $$;

-- RF-51: vigencia de métricas (metricas_vigentes / entradas_sin_reflejo_en_metricas).
CREATE FUNCTION diario.estado_vigencia_metricas(p_id_usuario uuid)
RETURNS TABLE (marca_temporal_calculo timestamp with time zone, metricas_vigentes boolean, entradas_sin_reflejo_en_metricas integer)
LANGUAGE sql STABLE AS $$
  SELECT m.marca_temporal_calculo,
         COALESCE(p.pendientes, 0) = 0 AND m.id_usuario IS NOT NULL,
         COALESCE(p.pendientes, 0)
    FROM (SELECT 1) AS base
    LEFT JOIN diario.metricas_actividad_usuario m ON m.id_usuario = p_id_usuario
    CROSS JOIN LATERAL (SELECT count(*)::integer AS pendientes FROM diario.entradas e
                         WHERE e.id_usuario = p_id_usuario
                           AND (m.marca_temporal_calculo IS NULL OR e.fecha_hora_registro > m.marca_temporal_calculo)) p
$$;

-- RF-49: entre nube_min y nube_max palabras al azar de la categoría; vacío si no alcanza el mínimo (FA-1).
CREATE FUNCTION diario.obtener_palabras_nube(p_categoria diario.categoria_palabra_enum)
RETURNS TABLE (palabra character varying)
LANGUAGE plpgsql VOLATILE AS $$
#variable_conflict use_column
DECLARE
  v_min integer := diario.parametro_entero('nube_min_palabras');
  v_max integer := diario.parametro_entero('nube_max_palabras');
  v_disp integer; v_tomar integer;
BEGIN
  SELECT count(*) INTO v_disp FROM diario.vw_banco_palabras_vigente b WHERE b.categoria = p_categoria;
  IF v_disp < v_min THEN RETURN; END IF;
  v_tomar := v_min + floor(random() * (LEAST(v_max, v_disp) - v_min + 1))::integer;
  RETURN QUERY SELECT b.palabra FROM diario.vw_banco_palabras_vigente b
                WHERE b.categoria = p_categoria ORDER BY random() LIMIT v_tomar;
END $$;

-- RF-157: única vía de supresión/anonimización. Solo ejecutable por dba (ver GRANT). Una transacción.
CREATE FUNCTION diario.ejecutar_supresion(p_id_solicitud uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  s diario.solicitudes_supresion%ROWTYPE;
  v_id_usuario uuid;
  v_n integer;
BEGIN
  SELECT * INTO s FROM diario.solicitudes_supresion WHERE id_solicitud = p_id_solicitud FOR UPDATE;
  IF NOT FOUND OR s.estado <> 'VERIFICADA' THEN
    RAISE EXCEPTION USING ERRCODE = 'DR007', MESSAGE = 'DIARIO_SOLICITUD_SUPRESION_INVALIDA', DETAIL = 'Debe existir y estar VERIFICADA';
  END IF;
  SELECT sp.id_usuario INTO v_id_usuario FROM administrativo.seudonimos_participante sp
   WHERE sp.codigo_participante = s.codigo_participante;
  IF v_id_usuario IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'DR007', MESSAGE = 'DIARIO_SOLICITUD_SUPRESION_INVALIDA', DETAIL = 'Participante inexistente';
  END IF;

  UPDATE diario.solicitudes_supresion SET estado = 'EN_EJECUCION' WHERE id_solicitud = p_id_solicitud;
  PERFORM set_config('diario.supresion_en_curso', p_id_solicitud::text, true);   -- solo esta transacción

  DELETE FROM diario.sugerencias_registro WHERE id_usuario = v_id_usuario;
  DELETE FROM diario.metricas_actividad_semanal WHERE id_usuario = v_id_usuario;
  DELETE FROM diario.metricas_actividad_usuario WHERE id_usuario = v_id_usuario;
  DELETE FROM diario.eventos_entrada WHERE id_usuario = v_id_usuario;
  UPDATE diario.auditoria_entradas
     SET id_usuario = NULL, id_actor = CASE WHEN id_actor = v_id_usuario THEN NULL ELSE id_actor END
   WHERE id_usuario = v_id_usuario OR id_actor = v_id_usuario;

  SELECT count(*)::integer INTO v_n FROM diario.entradas WHERE id_usuario = v_id_usuario;
  DELETE FROM diario.entradas_contenido
   WHERE id_entrada IN (SELECT e.id_entrada FROM diario.entradas e WHERE e.id_usuario = v_id_usuario);
  IF s.tipo_supresion = 'ANONIMIZACION' THEN
    UPDATE diario.entradas SET id_usuario = NULL, anonimizada = true, fecha_anonimizacion = clock_timestamp()
     WHERE id_usuario = v_id_usuario;
  ELSE
    DELETE FROM diario.entradas WHERE id_usuario = v_id_usuario;
  END IF;
  DELETE FROM administrativo.seudonimos_participante WHERE id_usuario = v_id_usuario;   -- destruye la correspondencia

  UPDATE diario.solicitudes_supresion
     SET estado = 'EJECUTADA', fecha_ejecucion = clock_timestamp(), ejecutado_por = session_user, entradas_afectadas = v_n
   WHERE id_solicitud = p_id_solicitud;
  INSERT INTO diario.auditoria_entradas (tipo_evento, detalle)
  VALUES ('SUPRESION_EJECUTADA', jsonb_build_object('id_solicitud', p_id_solicitud,
          'tipo_supresion', s.tipo_supresion, 'entradas_afectadas', v_n));
  RAISE NOTICE 'Pendiente fuera de este esquema: aplicar el mismo alcance a la copia derivada de M-05 (RF-54).';
  RETURN v_n;
END $$;

-- ----------------------------------------------------------------------------- 7. DATOS SEMILLA
INSERT INTO diario.parametros (clave, valor_entero, descripcion) VALUES
  ('limite_palabras',          100, 'RF-45: máximo de palabras por entrada'),
  ('tamano_pagina',             20, 'RF-47: tamaño de página por defecto del historial'),
  ('umbral_paginacion',         20, 'RF-47: sobre este total la paginación es obligatoria (la aplica el backend)'),
  ('tamano_pagina_maximo',     100, 'Tope de tamaño de página (añadido por diseño; no está en los RF)'),
  ('max_guias_visualizar',       3, 'RF-41: máximo de guías de escritura por entrada (las sirve M-04)'),
  ('nube_min_palabras',          8, 'RF-49: mínimo de palabras de la nube; también mínimo activo por categoría (RF-156)'),
  ('nube_max_palabras',         12, 'RF-49: máximo de palabras de la nube'),
  ('nube_max_seleccion',         3, 'RF-49: máximo de palabras que el usuario puede seleccionar'),
  ('dias_inactividad_sugerencia', 3, 'RF-49: días sin entrada que activan inactividad_3_dias');

INSERT INTO diario.versiones_catalogo (tipo_catalogo, version, descripcion_cambio, referencia_validacion)
VALUES ('ESTADO_EMOCIONAL', 1, 'Versión inicial de la escala nominal', 'RF-42: escala validada por el equipo de psicología');
INSERT INTO diario.catalogo_estado_emocional (version_catalogo, codigo_estado, etiqueta, orden) VALUES
  (1, 'ANSIOSO', 'Ansioso', 1), (1, 'IRRITABLE', 'Irritable', 2), (1, 'TRISTE', 'Triste', 3),
  (1, 'NEUTRO', 'Neutro', 4), (1, 'MOTIVADO', 'Motivado', 5), (1, 'NO_SEGURO', 'No estoy seguro', 6);
SELECT diario.activar_version_catalogo('ESTADO_EMOCIONAL', 1);
-- El banco de palabras NO se siembra: el contenido lo define psicología (RF-156). Se crea una versión
-- 'BANCO_PALABRAS', se cargan >= 8 palabras activas por categoría y se activa con la misma función.

-- ----------------------------------------------------------------------------- 8. PERMISOS
REVOKE ALL ON SCHEMA diario FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA diario FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA diario FROM PUBLIC;
GRANT USAGE ON SCHEMA diario TO dev_backend, dba;

-- dba: administración completa del esquema (catálogos, supresión, mantenimiento)
GRANT ALL ON ALL TABLES IN SCHEMA diario TO dba;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA diario TO dba;

-- dev_backend: solo lo que necesita la aplicación. Sin UPDATE/DELETE sobre entradas (RF-46).
GRANT SELECT, INSERT ON diario.entradas, diario.entradas_contenido, diario.auditoria_entradas TO dev_backend;
GRANT SELECT ON diario.parametros, diario.versiones_catalogo, diario.catalogo_estado_emocional, diario.banco_palabras,
                diario.vw_estados_emocionales_vigentes, diario.vw_banco_palabras_vigente, diario.vw_entradas_administrativo
   TO dev_backend;
GRANT SELECT, INSERT ON diario.eventos_entrada, diario.sugerencias_registro TO dev_backend;
GRANT UPDATE (procesado_en, intentos, ultimo_error) ON diario.eventos_entrada TO dev_backend;
GRANT UPDATE (estado, palabras_seleccionadas, id_entrada_resultante) ON diario.sugerencias_registro TO dev_backend;
GRANT SELECT, INSERT, UPDATE ON diario.metricas_actividad_usuario, diario.metricas_actividad_semanal TO dev_backend;
GRANT EXECUTE ON FUNCTION
  diario.registrar_entrada(uuid, text, character varying, smallint, boolean),
  diario.listar_historial(uuid, integer, integer, date, date, character varying, smallint),
  diario.datos_para_seguimiento(uuid, date, date),
  diario.indice_actividad_binaria(uuid, date, date),
  diario.refrescar_metricas_actividad(uuid, timestamp with time zone),
  diario.estado_vigencia_metricas(uuid),
  diario.obtener_palabras_nube(diario.categoria_palabra_enum),
  diario.contar_palabras(text), diario.parametro_entero(text), diario.consentimiento_vigente(uuid),
  diario.supresion_autorizada()
  TO dev_backend;
REVOKE EXECUTE ON FUNCTION diario.ejecutar_supresion(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION diario.ejecutar_supresion(uuid) TO dba;
-- solicitudes_supresion y activar_version_catalogo: solo dba (sin GRANT a dev_backend).

-- ----------------------------------------------------------------------------- 9. COMENTARIOS (trazabilidad RF)
COMMENT ON SCHEMA diario IS 'M-02 Diario. RF-40..52, RF-103, RF-155..157.';
COMMENT ON TABLE diario.entradas IS 'RF-40/42/44/46/103. Parte estructurada; inmutable (trigger + sin UPDATE/DELETE para dev_backend).';
COMMENT ON TABLE diario.entradas_contenido IS 'RF-40/45/46. Texto libre separado para minimización (RF-51/52) y supresión (RF-157).';
COMMENT ON TABLE diario.eventos_entrada IS 'Outbox de entradas registradas; consumidor: recálculo de métricas RF-50 / aviso a M-05.';
COMMENT ON TABLE diario.sugerencias_registro IS 'RF-49. Una fila por ocurrencia de evento; MOSTRADA -> ACEPTADA | IGNORADA.';
COMMENT ON TABLE diario.metricas_actividad_usuario IS 'RF-50. Escribe el worker; leen RF-51 (M-05) y RF-77 (M-08).';
COMMENT ON TABLE diario.metricas_actividad_semanal IS 'RF-50. Frecuencia/cumplimiento por unidad temporal; la mapeo fecha->unidad lo hace la aplicación (RF-22).';
COMMENT ON TABLE diario.versiones_catalogo IS 'RF-155/156. Versiones de catálogos; una sola vigente por tipo.';
COMMENT ON TABLE diario.catalogo_estado_emocional IS 'RF-155. Códigos estables; solo se desactivan.';
COMMENT ON TABLE diario.banco_palabras IS 'RF-156. Contenido definido por psicología (no sembrado).';
COMMENT ON TABLE diario.auditoria_entradas IS 'Bitácora interna del módulo. Solo inserción.';
COMMENT ON TABLE diario.solicitudes_supresion IS 'RF-157. Solo dba. Ejecutar con diario.ejecutar_supresion().';

COMMIT;