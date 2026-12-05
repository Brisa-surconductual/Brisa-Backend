BEGIN;

-- El mínimo de RF-156 también es el piso del parámetro que usa RF-49 al generar la nube.
ALTER TABLE diario.parametros ADD CONSTRAINT ck_nube_min_palabras_rf156
  CHECK (clave <> 'nube_min_palabras' OR valor_entero >= 8);

-- Refuerza la defensa original para dígitos Unicode y variantes de ancho completo.
-- La normalización se usa para validar y conserva intacta la palabra aprobada.
ALTER TABLE diario.banco_palabras ADD CONSTRAINT ck_banco_palabras_sin_digitos_rf156
  CHECK ((normalize(palabra::text, NFKC) COLLATE pg_catalog."und-x-icu") !~ '[[:digit:]@]');

CREATE OR REPLACE FUNCTION diario.trg_version_catalogo_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION USING ERRCODE = 'DR005', MESSAGE = 'DIARIO_CATALOGO_INMUTABLE',
      DETAIL = 'Las versiones no se eliminan';
  ELSIF TG_OP = 'INSERT' THEN
    IF NEW.vigente OR NEW.fecha_vigencia_desde IS NOT NULL THEN
      RAISE EXCEPTION USING ERRCODE = 'DR005', MESSAGE = 'DIARIO_CATALOGO_INMUTABLE',
        DETAIL = 'Cree la versión no vigente y actívela con diario.activar_version_catalogo()';
    END IF;
    RETURN NEW;
  END IF;

  IF (to_jsonb(NEW) - 'vigente' - 'fecha_vigencia_desde') <>
     (to_jsonb(OLD) - 'vigente' - 'fecha_vigencia_desde')
     OR ((NOT NEW.vigente OR OLD.vigente) AND
         NEW.fecha_vigencia_desde IS DISTINCT FROM OLD.fecha_vigencia_desde) THEN
    RAISE EXCEPTION USING ERRCODE = 'DR005', MESSAGE = 'DIARIO_CATALOGO_INMUTABLE',
      DETAIL = 'La fecha de publicación solo cambia al activar';
  END IF;

  IF NOT NEW.vigente OR OLD.vigente THEN
    RETURN NEW;
  END IF;

  IF NEW.tipo_catalogo = 'ESTADO_EMOCIONAL' THEN
    IF (SELECT count(*) FROM diario.catalogo_estado_emocional e
        WHERE e.version_catalogo = NEW.version AND e.activo
          AND e.codigo_estado IN ('NEUTRO', 'NO_SEGURO')) < 2 THEN
      RAISE EXCEPTION USING ERRCODE = 'DR006', MESSAGE = 'DIARIO_CATALOGO_INCOMPLETO',
        DETAIL = 'NEUTRO y NO_SEGURO deben estar activos';
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM unnest(enum_range(NULL::diario.categoria_palabra_enum)) AS categorias(categoria)
      WHERE (SELECT count(*) FROM diario.banco_palabras b
             WHERE b.version_banco = NEW.version AND b.categoria = categorias.categoria AND b.activo)
            < diario.parametro_entero('nube_min_palabras')
    ) THEN
      RAISE EXCEPTION USING ERRCODE = 'DR006', MESSAGE = 'DIARIO_CATALOGO_INCOMPLETO',
        DETAIL = 'Cada categoría requiere el mínimo de palabras activas';
    END IF;
    IF (SELECT count(*) FROM diario.mapeo_evento_categoria m WHERE m.version_banco = NEW.version)
       <> cardinality(enum_range(NULL::diario.evento_activacion_enum)) THEN
      RAISE EXCEPTION USING ERRCODE = 'DR006', MESSAGE = 'DIARIO_CATALOGO_INCOMPLETO',
        DETAIL = 'El mapeo de eventos a categorías está incompleto';
    END IF;
  END IF;
  RETURN NEW;
END $$;

-- Escribe la misma fila sin cambiar el dato. Así dos mutaciones de la misma
-- versión se serializan incluso con REPEATABLE READ, donde un bloqueo solo
-- de lectura permitiría validar el mínimo con una instantánea obsoleta.
CREATE FUNCTION diario.bloquear_version_catalogo(
  p_tipo diario.tipo_catalogo_enum, p_version integer
) RETURNS diario.versiones_catalogo
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_version diario.versiones_catalogo;
BEGIN
  UPDATE diario.versiones_catalogo v SET vigente = v.vigente
   WHERE v.tipo_catalogo = p_tipo AND v.version = p_version
   RETURNING v.* INTO v_version;
  RETURN v_version;
END $$;

REVOKE ALL ON FUNCTION diario.bloquear_version_catalogo(diario.tipo_catalogo_enum, integer)
  FROM PUBLIC, dev_backend;
GRANT EXECUTE ON FUNCTION diario.bloquear_version_catalogo(diario.tipo_catalogo_enum, integer)
  TO dba;

CREATE OR REPLACE FUNCTION diario.trg_catalogo_estado_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_version diario.versiones_catalogo;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION USING ERRCODE = 'DR005', MESSAGE = 'DIARIO_CATALOGO_INMUTABLE',
      DETAIL = 'Los estados no se eliminan';
  END IF;

  IF TG_OP = 'UPDATE' AND (to_jsonb(NEW) - 'activo') <> (to_jsonb(OLD) - 'activo') THEN
    RAISE EXCEPTION USING ERRCODE = 'DR005', MESSAGE = 'DIARIO_CATALOGO_INMUTABLE',
      DETAIL = 'Solo activo es modificable';
  END IF;

  v_version := diario.bloquear_version_catalogo(NEW.tipo_catalogo, NEW.version_catalogo);
  IF TG_OP = 'INSERT' THEN
    IF v_version.fecha_vigencia_desde IS NOT NULL THEN
      RAISE EXCEPTION USING ERRCODE = 'DR005', MESSAGE = 'DIARIO_CATALOGO_INMUTABLE',
        DETAIL = 'No se agregan estados a una versión publicada';
    END IF;
  ELSIF NEW.activo IS DISTINCT FROM OLD.activo AND v_version.fecha_vigencia_desde IS NOT NULL THEN
    IF NOT v_version.vigente OR NEW.activo THEN
      RAISE EXCEPTION USING ERRCODE = 'DR005', MESSAGE = 'DIARIO_CATALOGO_INMUTABLE',
        DETAIL = 'Solo se permite desactivar estados de la versión vigente';
    END IF;
    IF OLD.codigo_estado IN ('NEUTRO', 'NO_SEGURO') THEN
      RAISE EXCEPTION USING ERRCODE = 'DR006', MESSAGE = 'DIARIO_CATALOGO_INCOMPLETO',
        DETAIL = 'NEUTRO y NO_SEGURO deben permanecer activos';
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION diario.trg_banco_palabras_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_version diario.versiones_catalogo;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION USING ERRCODE = 'DR005', MESSAGE = 'DIARIO_CATALOGO_INMUTABLE',
      DETAIL = 'Las palabras no se eliminan';
  END IF;

  IF TG_OP = 'UPDATE' AND (to_jsonb(NEW) - 'activo') <> (to_jsonb(OLD) - 'activo') THEN
    RAISE EXCEPTION USING ERRCODE = 'DR005', MESSAGE = 'DIARIO_CATALOGO_INMUTABLE',
      DETAIL = 'Solo activo es modificable';
  END IF;

  v_version := diario.bloquear_version_catalogo(NEW.tipo_catalogo, NEW.version_banco);
  IF TG_OP = 'INSERT' THEN
    IF v_version.fecha_vigencia_desde IS NOT NULL THEN
      RAISE EXCEPTION USING ERRCODE = 'DR005', MESSAGE = 'DIARIO_CATALOGO_INMUTABLE',
        DETAIL = 'No se agregan palabras a una versión publicada';
    END IF;
  ELSIF NEW.activo IS DISTINCT FROM OLD.activo AND v_version.fecha_vigencia_desde IS NOT NULL THEN
    IF NOT v_version.vigente OR NEW.activo THEN
      RAISE EXCEPTION USING ERRCODE = 'DR005', MESSAGE = 'DIARIO_CATALOGO_INMUTABLE',
        DETAIL = 'Solo se permite desactivar palabras de la versión vigente';
    END IF;
    IF (SELECT count(*) FROM diario.banco_palabras b
        WHERE b.version_banco = OLD.version_banco AND b.categoria = OLD.categoria AND b.activo)
       <= diario.parametro_entero('nube_min_palabras') THEN
      RAISE EXCEPTION USING ERRCODE = 'DR006', MESSAGE = 'DIARIO_CATALOGO_INCOMPLETO',
        DETAIL = 'La categoría quedaría bajo el mínimo';
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION diario.trg_mapeo_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_version diario.versiones_catalogo;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION USING ERRCODE = 'DR005', MESSAGE = 'DIARIO_CATALOGO_INMUTABLE',
      DETAIL = 'El mapeo no se modifica: cree otra versión del banco';
  END IF;
  v_version := diario.bloquear_version_catalogo(NEW.tipo_catalogo, NEW.version_banco);
  IF v_version.fecha_vigencia_desde IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'DR005', MESSAGE = 'DIARIO_CATALOGO_INMUTABLE',
      DETAIL = 'No se agrega mapeo a una versión publicada';
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION diario.trg_catalogo_no_truncate() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION USING ERRCODE = 'DR005', MESSAGE = 'DIARIO_CATALOGO_INMUTABLE',
    DETAIL = 'El contenido versionado no se vacía';
END $$;

REVOKE ALL ON FUNCTION diario.trg_catalogo_no_truncate() FROM PUBLIC;

CREATE TRIGGER trg_version_catalogo_no_truncate BEFORE TRUNCATE ON diario.versiones_catalogo
  FOR EACH STATEMENT EXECUTE FUNCTION diario.trg_catalogo_no_truncate();
CREATE TRIGGER trg_catalogo_estado_no_truncate BEFORE TRUNCATE ON diario.catalogo_estado_emocional
  FOR EACH STATEMENT EXECUTE FUNCTION diario.trg_catalogo_no_truncate();
CREATE TRIGGER trg_banco_palabras_no_truncate BEFORE TRUNCATE ON diario.banco_palabras
  FOR EACH STATEMENT EXECUTE FUNCTION diario.trg_catalogo_no_truncate();
CREATE OR REPLACE TRIGGER trg_mapeo_no_truncate BEFORE TRUNCATE ON diario.mapeo_evento_categoria
  FOR EACH STATEMENT EXECUTE FUNCTION diario.trg_catalogo_no_truncate();

CREATE OR REPLACE FUNCTION diario.activar_version_catalogo(
  p_tipo diario.tipo_catalogo_enum, p_version integer
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_vigente boolean;
BEGIN
  -- La clave distingue los tipos de catálogo de otros bloqueos de Diario.
  PERFORM pg_advisory_xact_lock(155156, CASE p_tipo WHEN 'ESTADO_EMOCIONAL' THEN 1 ELSE 2 END);
  SELECT v.vigente INTO v_vigente
    FROM diario.versiones_catalogo v
   WHERE v.tipo_catalogo = p_tipo AND v.version = p_version
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'DR006', MESSAGE = 'DIARIO_CATALOGO_INCOMPLETO',
      DETAIL = 'Versión inexistente';
  END IF;
  IF v_vigente THEN
    RETURN;
  END IF;

  UPDATE diario.versiones_catalogo SET vigente = false
   WHERE tipo_catalogo = p_tipo AND vigente;
  UPDATE diario.versiones_catalogo SET vigente = true, fecha_vigencia_desde = clock_timestamp()
   WHERE tipo_catalogo = p_tipo AND version = p_version;
END $$;

-- El DBA prepara contenido. El cambio de vigencia pasa por la función.
REVOKE UPDATE ON diario.versiones_catalogo FROM dba;
REVOKE ALL ON FUNCTION diario.activar_version_catalogo(diario.tipo_catalogo_enum, integer)
  FROM PUBLIC, dev_backend;
GRANT EXECUTE ON FUNCTION diario.activar_version_catalogo(diario.tipo_catalogo_enum, integer)
  TO dba;

COMMIT;
