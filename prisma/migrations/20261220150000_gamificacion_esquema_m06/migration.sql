-- =============================================================================
-- BRISA · M-06 Gamificación y storytelling: esquema `gamificacion`
-- HU #679 (RF-104 a RF-121 y RF-167 a RF-169; RF-111 está eliminado).
--
--   * La BD garantiza la integridad; el comportamiento vive en TS.
--   * Capítulos globales: el 1:1 con las unidades se exige dentro de cada
--     cronograma (hay un cronograma por cohorte).
--   * No se guarda la pausa de Brisa (RF-168, solo en el aparato), datos de M-05
--     ni `tiene_historia` (pertenece a M-04).
--   * Reversión: down.sql en esta carpeta.
--   * schema.prisma no se edita: se regenera en CI.
--
-- Roles de BD esperados: brisa_app (aplicación), dev_backend, brisa_rw, dba.
-- SQLSTATE: GM403 registro inmutable.
-- =============================================================================
BEGIN;

CREATE SCHEMA gamificacion;
COMMENT ON SCHEMA gamificacion IS 'M-06 Gamificación y storytelling';

-- -----------------------------------------------------------------------------
-- 1. Permisos por defecto (antes de crear objetos). Cubren también las tablas
--    futuras del esquema creadas por el mismo rol que ejecuta las migraciones.
--    Una tabla futura de solo inserción debe revocar lo que sobre.
-- -----------------------------------------------------------------------------
DO $$
DECLARE v_rol text;
BEGIN
  FOREACH v_rol IN ARRAY ARRAY['brisa_app', 'dev_backend', 'brisa_rw'] LOOP
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = v_rol) THEN
      EXECUTE format('GRANT USAGE ON SCHEMA gamificacion TO %I', v_rol);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA gamificacion GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO %I', v_rol);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA gamificacion GRANT USAGE, SELECT ON SEQUENCES TO %I', v_rol);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA gamificacion GRANT EXECUTE ON FUNCTIONS TO %I', v_rol);
    END IF;
  END LOOP;

  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'dba') THEN
    GRANT ALL ON SCHEMA gamificacion TO dba;
    ALTER DEFAULT PRIVILEGES IN SCHEMA gamificacion GRANT ALL ON TABLES TO dba;
    ALTER DEFAULT PRIVILEGES IN SCHEMA gamificacion GRANT ALL ON SEQUENCES TO dba;
  END IF;
END
$$;

-- -----------------------------------------------------------------------------
-- 2. Enums. El orden de etapa_brisa_enum es el crecimiento de Brisa (RF-109).
-- -----------------------------------------------------------------------------
CREATE TYPE gamificacion.fase_narrativa_enum AS ENUM ('INICIO', 'DESARROLLO', 'CIERRE');
CREATE TYPE gamificacion.etapa_brisa_enum AS ENUM ('SEMILLA', 'BROTE', 'PLANTA_JOVEN', 'PLANTA_MADURA', 'FLORACION');
CREATE TYPE gamificacion.expresion_brisa_enum AS ENUM ('TRANQUILA', 'ALEGRE', 'ORGULLOSA', 'ACOMPANANTE');
CREATE TYPE gamificacion.estado_mapeo_enum AS ENUM ('ACTIVO', 'INACTIVO', 'BORRADOR');
CREATE TYPE gamificacion.estado_capitulo_enum AS ENUM ('BORRADOR', 'PUBLICADO', 'INACTIVO');
CREATE TYPE gamificacion.tipo_recurso_brisa_enum AS ENUM ('IMAGEN_FIJA_NOTIFICACION', 'IMAGEN_ETAPA', 'ACCESORIO', 'ESCENARIO', 'RECURSO_DINAMICO_M06');
CREATE TYPE gamificacion.estado_recurso_brisa_enum AS ENUM ('BORRADOR', 'PUBLICADO', 'ARCHIVADO');
CREATE TYPE gamificacion.situacion_voz_enum AS ENUM ('BIENVENIDA', 'LOGRO_RACHA', 'SOS', 'RECAIDA', 'INACTIVIDAD', 'FINALIZACION', 'TOQUE_CONTEXTUAL');
CREATE TYPE gamificacion.tono_voz_enum AS ENUM ('CALIDO', 'ALEGRE_SIN_EXAGERAR', 'CALMADO', 'ACOMPANANTE', 'SUAVE', 'ORGULLOSO_SERENO');
CREATE TYPE gamificacion.canal_texto_enum AS ENUM ('APP', 'NOTIFICACION_PUSH', 'CAMPANA');
CREATE TYPE gamificacion.resultado_validacion_lenguaje_enum AS ENUM ('APROBADO', 'RECHAZADO_TERMINO_PROHIBIDO', 'RECHAZADO_TONO', 'RECHAZADO_PRIVACIDAD');
CREATE TYPE gamificacion.estado_logro_enum AS ENUM ('BORRADOR', 'ACTIVO', 'INACTIVO');
CREATE TYPE gamificacion.condicion_logro_enum AS ENUM ('CAPITULO_COMPLETADO', 'FASE_ALCANZADA', 'PROGRAMA_FINALIZADO');
CREATE TYPE gamificacion.estado_perfil_enum AS ENUM ('ACTIVO', 'DESACTIVADO', 'GRADUADO');
CREATE TYPE gamificacion.tipo_celebracion_enum AS ENUM ('LOGRO_DESBLOQUEADO', 'CAMBIO_ETAPA');
CREATE TYPE gamificacion.estado_presentacion_enum AS ENUM ('PENDIENTE', 'PRESENTADO');
CREATE TYPE gamificacion.tipo_interaccion_enum AS ENUM ('CAPITULO_ABIERTO', 'RESUMEN_CONSULTADO');
CREATE TYPE gamificacion.tipo_evento_narrativo_enum AS ENUM (
  'INICIALIZACION_CRONOGRAMA', 'AVANCE_CAPITULO', 'DESBLOQUEO_LOGRO', 'CAMBIO_ETAPA',
  'GRADUACION_SIMBOLICA', 'ACTIVACION_MODULO', 'DESACTIVACION_MODULO', 'GESTION_RECURSO_BRISA'
);
CREATE TYPE gamificacion.estado_agregacion_enum AS ENUM ('ACTUALIZADO', 'PENDIENTE', 'ERROR_ACTUALIZACION');

-- -----------------------------------------------------------------------------
-- 3. Recursos gráficos y voz de Brisa (RF-167, RF-169)
-- -----------------------------------------------------------------------------
CREATE TABLE gamificacion.recurso (
  id_recurso           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo                 gamificacion.tipo_recurso_brisa_enum NOT NULL,
  id_etapa             gamificacion.etapa_brisa_enum,
  expresion            gamificacion.expresion_brisa_enum,
  nombre               varchar(80) NOT NULL,
  uso_sugerido         varchar(200),
  orden                smallint,
  estado               gamificacion.estado_recurso_brisa_enum NOT NULL DEFAULT 'BORRADOR',
  id_version_publicada uuid,
  fecha_creacion       timestamptz NOT NULL DEFAULT now(),
  fecha_actualizacion  timestamptz NOT NULL DEFAULT now(),
  -- Prisma exige que la FK compuesta de la versión publicada sea única.
  CONSTRAINT uq_recurso_version_publicada UNIQUE (id_version_publicada, id_recurso),
  CONSTRAINT ck_recurso_nombre CHECK (nombre ~ '\S'),
  CONSTRAINT ck_recurso_etapa CHECK ((tipo IN ('IMAGEN_ETAPA', 'RECURSO_DINAMICO_M06')) = (id_etapa IS NOT NULL)),
  CONSTRAINT ck_recurso_expresion CHECK ((tipo = 'RECURSO_DINAMICO_M06') = (expresion IS NOT NULL)),
  CONSTRAINT ck_recurso_orden CHECK ((tipo = 'ACCESORIO') = (orden IS NOT NULL) AND (orden IS NULL OR orden > 0)),
  CONSTRAINT ck_recurso_publicado CHECK (estado <> 'PUBLICADO' OR id_version_publicada IS NOT NULL)
);

CREATE UNIQUE INDEX uq_recurso_notificacion_publicada ON gamificacion.recurso (tipo)
  WHERE tipo = 'IMAGEN_FIJA_NOTIFICACION' AND estado = 'PUBLICADO';
CREATE UNIQUE INDEX uq_recurso_imagen_etapa ON gamificacion.recurso (id_etapa)
  WHERE tipo = 'IMAGEN_ETAPA' AND estado <> 'ARCHIVADO';
CREATE UNIQUE INDEX uq_recurso_orden_accesorio ON gamificacion.recurso (orden)
  WHERE tipo = 'ACCESORIO' AND estado <> 'ARCHIVADO';

CREATE TABLE gamificacion.recurso_version (
  id_version        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  id_recurso        uuid NOT NULL REFERENCES gamificacion.recurso (id_recurso),
  version           integer NOT NULL,
  clave_objeto      text NOT NULL,
  variantes         jsonb,
  texto_alternativo varchar(250),
  peso_kb           integer NOT NULL,
  creado_por        uuid NOT NULL,
  fecha_creacion    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_recurso_version UNIQUE (id_recurso, version),
  CONSTRAINT uq_recurso_version_recurso UNIQUE (id_version, id_recurso),
  CONSTRAINT ck_recurso_version_numero CHECK (version > 0),
  CONSTRAINT ck_recurso_version_peso CHECK (peso_kb > 0),
  CONSTRAINT ck_recurso_version_alt CHECK (texto_alternativo IS NULL OR texto_alternativo ~ '\S')
);

-- La versión publicada debe ser una versión del mismo recurso.
ALTER TABLE gamificacion.recurso ADD CONSTRAINT fk_recurso_version_publicada
  FOREIGN KEY (id_version_publicada, id_recurso)
  REFERENCES gamificacion.recurso_version (id_version, id_recurso);

CREATE TABLE gamificacion.texto_brisa (
  id_texto             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  id_serie             uuid NOT NULL DEFAULT gen_random_uuid(),
  version              integer NOT NULL DEFAULT 1,
  situacion            gamificacion.situacion_voz_enum NOT NULL,
  tono                 gamificacion.tono_voz_enum NOT NULL,
  canal                gamificacion.canal_texto_enum NOT NULL,
  texto                varchar(500) NOT NULL,
  estado               gamificacion.estado_recurso_brisa_enum NOT NULL DEFAULT 'BORRADOR',
  resultado_validacion gamificacion.resultado_validacion_lenguaje_enum,
  creado_por           uuid NOT NULL,
  fecha_creacion       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_texto_brisa_version UNIQUE (id_serie, version),
  CONSTRAINT ck_texto_brisa_version CHECK (version > 0),
  CONSTRAINT ck_texto_brisa_texto CHECK (texto ~ '\S'),
  -- RF-167: solo se publica lo que pasó la validación de lenguaje.
  CONSTRAINT ck_texto_brisa_publicado CHECK (
    estado <> 'PUBLICADO' OR resultado_validacion IS NOT DISTINCT FROM 'APROBADO'
  )
);

CREATE UNIQUE INDEX uq_texto_brisa_publicado ON gamificacion.texto_brisa (id_serie)
  WHERE estado = 'PUBLICADO';
CREATE INDEX ix_texto_brisa_situacion ON gamificacion.texto_brisa (situacion, canal, estado);

-- -----------------------------------------------------------------------------
-- 4. Historia (RF-105, RF-114, RF-121)
-- -----------------------------------------------------------------------------
CREATE TABLE gamificacion.fase (
  codigo gamificacion.fase_narrativa_enum PRIMARY KEY,
  orden  smallint NOT NULL,
  CONSTRAINT uq_fase_orden UNIQUE (orden),
  CONSTRAINT ck_fase_orden CHECK (
    orden = CASE codigo WHEN 'INICIO' THEN 1 WHEN 'DESARROLLO' THEN 2 ELSE 3 END
  )
);

CREATE TABLE gamificacion.capitulo (
  id_capitulo         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  id_fase             gamificacion.fase_narrativa_enum NOT NULL REFERENCES gamificacion.fase (codigo),
  orden_capitulo      integer NOT NULL,
  fecha_creacion      timestamptz NOT NULL DEFAULT now(),
  fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
  -- Diferible para reordenar dentro de una transacción.
  CONSTRAINT uq_capitulo_fase_orden UNIQUE (id_fase, orden_capitulo) DEFERRABLE INITIALLY IMMEDIATE,
  CONSTRAINT uq_capitulo_fase UNIQUE (id_capitulo, id_fase),
  CONSTRAINT ck_capitulo_orden CHECK (orden_capitulo > 0)
);

CREATE TABLE gamificacion.mapeo (
  id_mapeo            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  id_cronograma       uuid NOT NULL,
  id_unidad_temporal  uuid NOT NULL,
  id_capitulo         uuid NOT NULL REFERENCES gamificacion.capitulo (id_capitulo),
  orden_ejecucion     integer NOT NULL DEFAULT 1,
  estado              gamificacion.estado_mapeo_enum NOT NULL DEFAULT 'BORRADOR',
  fecha_creacion      timestamptz NOT NULL DEFAULT now(),
  fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_mapeo_orden CHECK (orden_ejecucion > 0),
  CONSTRAINT uq_mapeo_unidad UNIQUE (id_unidad_temporal),
  CONSTRAINT uq_mapeo_cronograma_capitulo UNIQUE (id_cronograma, id_capitulo) DEFERRABLE INITIALLY IMMEDIATE,
  CONSTRAINT fk_mapeo_unidad FOREIGN KEY (id_unidad_temporal)
    REFERENCES cronograma.unidades_temporales (id_unidad_temporal) ON DELETE CASCADE
);

CREATE INDEX ix_mapeo_capitulo ON gamificacion.mapeo (id_capitulo);

-- El cronograma del mapeo siempre es el de la unidad.
-- SECURITY DEFINER: quien mapea no necesita permisos sobre las tablas de M-04.
CREATE FUNCTION gamificacion.fn_mapeo_cronograma() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  SELECT u.id_cronograma INTO NEW.id_cronograma
  FROM cronograma.unidades_temporales u
  WHERE u.id_unidad_temporal = NEW.id_unidad_temporal;
  IF NOT FOUND THEN
    RAISE foreign_key_violation USING MESSAGE = 'La unidad temporal no existe';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER trg_mapeo_cronograma BEFORE INSERT OR UPDATE ON gamificacion.mapeo
  FOR EACH ROW EXECUTE FUNCTION gamificacion.fn_mapeo_cronograma();

CREATE TABLE gamificacion.contenido_capitulo (
  id_contenido         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  id_capitulo          uuid NOT NULL REFERENCES gamificacion.capitulo (id_capitulo),
  version              integer NOT NULL DEFAULT 1,
  estado               gamificacion.estado_capitulo_enum NOT NULL DEFAULT 'BORRADOR',
  titulo               varchar(150),
  texto_historia       text,
  mensaje_terapeutico  text,
  id_etapa             gamificacion.etapa_brisa_enum,
  expresion            gamificacion.expresion_brisa_enum,
  -- Versiones de recurso (accesorios) tal como se publicaron.
  accesorios           uuid[] NOT NULL DEFAULT '{}',
  id_version_escenario uuid REFERENCES gamificacion.recurso_version (id_version),
  creado_por           uuid NOT NULL,
  fecha_creacion       timestamptz NOT NULL DEFAULT now(),
  fecha_actualizacion  timestamptz NOT NULL DEFAULT now(),
  fecha_publicacion    timestamptz,
  CONSTRAINT uq_contenido_capitulo_version UNIQUE (id_capitulo, version),
  CONSTRAINT uq_contenido_capitulo_propio UNIQUE (id_contenido, id_capitulo),
  CONSTRAINT ck_contenido_version CHECK (version > 0),
  CONSTRAINT ck_contenido_publicado CHECK (
    estado <> 'PUBLICADO' OR (
      coalesce(titulo, '') ~ '\S'
      AND coalesce(texto_historia, '') ~ '\S'
      AND coalesce(mensaje_terapeutico, '') ~ '\S'
      AND id_etapa IS NOT NULL AND expresion IS NOT NULL
      AND id_version_escenario IS NOT NULL AND fecha_publicacion IS NOT NULL
    )
  )
);

CREATE UNIQUE INDEX uq_contenido_borrador ON gamificacion.contenido_capitulo (id_capitulo)
  WHERE estado = 'BORRADOR';
CREATE UNIQUE INDEX uq_contenido_publicado ON gamificacion.contenido_capitulo (id_capitulo)
  WHERE estado = 'PUBLICADO';

-- -----------------------------------------------------------------------------
-- 5. Logros (RF-110, RF-115)
-- -----------------------------------------------------------------------------
CREATE TABLE gamificacion.logro (
  id_logro            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  estado              gamificacion.estado_logro_enum NOT NULL DEFAULT 'BORRADOR',
  id_version_vigente  uuid,
  fecha_creacion      timestamptz NOT NULL DEFAULT now(),
  fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_logro_version_vigente UNIQUE (id_version_vigente, id_logro),
  CONSTRAINT ck_logro_activo CHECK (estado <> 'ACTIVO' OR id_version_vigente IS NOT NULL)
);

CREATE TABLE gamificacion.logro_version (
  id_version         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  id_logro           uuid NOT NULL REFERENCES gamificacion.logro (id_logro),
  version            integer NOT NULL,
  nombre             varchar(100) NOT NULL,
  descripcion        varchar(500),
  condicion          gamificacion.condicion_logro_enum,
  id_capitulo        uuid REFERENCES gamificacion.capitulo (id_capitulo),
  id_fase            gamificacion.fase_narrativa_enum REFERENCES gamificacion.fase (codigo),
  id_version_recurso uuid REFERENCES gamificacion.recurso_version (id_version),
  creado_por         uuid NOT NULL,
  fecha_creacion     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_logro_version UNIQUE (id_logro, version),
  CONSTRAINT uq_logro_version_logro UNIQUE (id_version, id_logro),
  CONSTRAINT ck_logro_version_numero CHECK (version > 0),
  CONSTRAINT ck_logro_version_nombre CHECK (nombre ~ '\S'),
  CONSTRAINT ck_logro_version_capitulo CHECK (id_capitulo IS NULL OR condicion IS NOT DISTINCT FROM 'CAPITULO_COMPLETADO'),
  CONSTRAINT ck_logro_version_fase CHECK (id_fase IS NULL OR condicion IS NOT DISTINCT FROM 'FASE_ALCANZADA')
);

ALTER TABLE gamificacion.logro ADD CONSTRAINT fk_logro_version_vigente
  FOREIGN KEY (id_version_vigente, id_logro)
  REFERENCES gamificacion.logro_version (id_version, id_logro);

-- -----------------------------------------------------------------------------
-- 6. Estudiante (RF-104, RF-110, RF-113, RF-116, RF-120)
-- -----------------------------------------------------------------------------
CREATE TABLE gamificacion.perfil_narrativo (
  id_perfil            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  id_usuario           uuid NOT NULL REFERENCES usuario.usuarios (id_usuario) ON DELETE CASCADE,
  estado               gamificacion.estado_perfil_enum NOT NULL DEFAULT 'ACTIVO',
  id_fase              gamificacion.fase_narrativa_enum NOT NULL DEFAULT 'INICIO' REFERENCES gamificacion.fase (codigo),
  id_capitulo_activo   uuid,
  id_etapa             gamificacion.etapa_brisa_enum NOT NULL DEFAULT 'SEMILLA',
  desfase_unidades     integer NOT NULL DEFAULT 0,
  fecha_inicializacion timestamptz NOT NULL DEFAULT now(),
  fecha_graduacion     timestamptz,
  fecha_actualizacion  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_perfil_usuario UNIQUE (id_usuario),
  -- El capítulo activo pertenece a la fase del perfil (RF-104).
  CONSTRAINT fk_perfil_capitulo_fase FOREIGN KEY (id_capitulo_activo, id_fase)
    REFERENCES gamificacion.capitulo (id_capitulo, id_fase) ON UPDATE CASCADE,
  CONSTRAINT ck_perfil_sin_capitulo CHECK (
    id_capitulo_activo IS NOT NULL OR (id_fase = 'INICIO' AND id_etapa = 'SEMILLA')
  ),
  CONSTRAINT ck_perfil_desfase CHECK (desfase_unidades >= 0),
  CONSTRAINT ck_perfil_graduacion CHECK ((estado = 'GRADUADO') = (fecha_graduacion IS NOT NULL))
);

CREATE TABLE gamificacion.semana_vivida (
  id_semana            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  id_usuario           uuid NOT NULL REFERENCES usuario.usuarios (id_usuario) ON DELETE CASCADE,
  id_capitulo          uuid NOT NULL,
  id_contenido         uuid NOT NULL,
  -- Nula cuando la historia sigue después de terminar el cronograma (RF-106).
  id_unidad_temporal   uuid REFERENCES cronograma.unidades_temporales (id_unidad_temporal),
  id_etapa             gamificacion.etapa_brisa_enum NOT NULL,
  expresion            gamificacion.expresion_brisa_enum NOT NULL,
  accesorios           uuid[] NOT NULL DEFAULT '{}',
  id_version_escenario uuid NOT NULL REFERENCES gamificacion.recurso_version (id_version),
  fecha_inicio         timestamptz NOT NULL DEFAULT now(),
  fecha_completado     timestamptz,
  CONSTRAINT uq_semana_usuario_capitulo UNIQUE (id_usuario, id_capitulo),
  CONSTRAINT fk_semana_contenido FOREIGN KEY (id_contenido, id_capitulo)
    REFERENCES gamificacion.contenido_capitulo (id_contenido, id_capitulo),
  CONSTRAINT ck_semana_periodo CHECK (fecha_completado IS NULL OR fecha_completado >= fecha_inicio)
);

CREATE TABLE gamificacion.logro_usuario (
  id_usuario       uuid NOT NULL REFERENCES usuario.usuarios (id_usuario) ON DELETE CASCADE,
  id_logro         uuid NOT NULL REFERENCES gamificacion.logro (id_logro),
  id_version_logro uuid NOT NULL,
  fecha_desbloqueo timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_logro_usuario PRIMARY KEY (id_usuario, id_logro),
  CONSTRAINT fk_logro_usuario_version FOREIGN KEY (id_version_logro, id_logro)
    REFERENCES gamificacion.logro_version (id_version, id_logro)
);

CREATE TABLE gamificacion.celebracion (
  id_celebracion     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  id_usuario         uuid NOT NULL REFERENCES usuario.usuarios (id_usuario) ON DELETE CASCADE,
  tipo               gamificacion.tipo_celebracion_enum NOT NULL,
  id_logro           uuid REFERENCES gamificacion.logro (id_logro),
  id_etapa           gamificacion.etapa_brisa_enum,
  mensaje            varchar(500) NOT NULL,
  expresion          gamificacion.expresion_brisa_enum,
  estado             gamificacion.estado_presentacion_enum NOT NULL DEFAULT 'PENDIENTE',
  evento_emitido_m07 boolean NOT NULL DEFAULT false,
  fecha_creacion     timestamptz NOT NULL DEFAULT now(),
  fecha_presentacion timestamptz,
  CONSTRAINT ck_celebracion_tipo CHECK (
    (tipo = 'LOGRO_DESBLOQUEADO') = (id_logro IS NOT NULL)
    AND (tipo = 'CAMBIO_ETAPA') = (id_etapa IS NOT NULL)
  ),
  CONSTRAINT ck_celebracion_presentacion CHECK ((estado = 'PRESENTADO') = (fecha_presentacion IS NOT NULL))
);

CREATE UNIQUE INDEX uq_celebracion_logro ON gamificacion.celebracion (id_usuario, id_logro)
  WHERE id_logro IS NOT NULL;
CREATE UNIQUE INDEX uq_celebracion_etapa ON gamificacion.celebracion (id_usuario, id_etapa)
  WHERE id_etapa IS NOT NULL;
CREATE INDEX ix_celebracion_usuario_estado ON gamificacion.celebracion (id_usuario, estado);

CREATE TABLE gamificacion.interaccion (
  id_interaccion uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  id_usuario     uuid NOT NULL REFERENCES usuario.usuarios (id_usuario) ON DELETE CASCADE,
  tipo           gamificacion.tipo_interaccion_enum NOT NULL,
  id_capitulo    uuid REFERENCES gamificacion.capitulo (id_capitulo),
  marca_temporal timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX ix_interaccion_usuario_fecha ON gamificacion.interaccion (id_usuario, marca_temporal);

CREATE TABLE gamificacion.periodo_desactivacion (
  id_periodo   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  id_usuario   uuid NOT NULL REFERENCES usuario.usuarios (id_usuario) ON DELETE CASCADE,
  fecha_inicio timestamptz NOT NULL DEFAULT now(),
  fecha_fin    timestamptz,
  CONSTRAINT ck_periodo_fechas CHECK (fecha_fin IS NULL OR fecha_fin >= fecha_inicio)
);

CREATE UNIQUE INDEX uq_periodo_abierto ON gamificacion.periodo_desactivacion (id_usuario)
  WHERE fecha_fin IS NULL;
CREATE INDEX ix_periodo_usuario_fecha ON gamificacion.periodo_desactivacion (id_usuario, fecha_inicio);

-- -----------------------------------------------------------------------------
-- 7. Control y reportes (RF-117, RF-119)
-- -----------------------------------------------------------------------------
-- Sin FK al usuario: el registro sobrevive a la cuenta.
CREATE TABLE gamificacion.bitacora (
  id_registro          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo_evento          gamificacion.tipo_evento_narrativo_enum NOT NULL,
  id_usuario           uuid NOT NULL,
  id_recurso_narrativo uuid,
  estado_anterior      jsonb,
  estado_nuevo         jsonb,
  id_sesion            uuid,
  marca_temporal       timestamptz NOT NULL DEFAULT now(),
  fecha_registro       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX ix_bitacora_usuario_fecha ON gamificacion.bitacora (id_usuario, marca_temporal DESC);
CREATE INDEX ix_bitacora_fecha ON gamificacion.bitacora (marca_temporal DESC);

CREATE FUNCTION gamificacion.fn_bloquear_mutacion() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'El registro es inmutable' USING ERRCODE = 'GM403';
END
$$;

CREATE TRIGGER trg_bitacora_inmutable BEFORE UPDATE OR DELETE OR TRUNCATE ON gamificacion.bitacora
  FOR EACH STATEMENT EXECUTE FUNCTION gamificacion.fn_bloquear_mutacion();

CREATE TABLE gamificacion.agregado_cohorte (
  id_cohorte                uuid PRIMARY KEY,
  id_unidad_temporal        uuid,
  total_usuarios            integer NOT NULL DEFAULT 0,
  por_fase                  jsonb NOT NULL DEFAULT '[]',
  total_programa_completado integer NOT NULL DEFAULT 0,
  total_con_logros          integer NOT NULL DEFAULT 0,
  total_logros              integer NOT NULL DEFAULT 0,
  fecha_actualizacion       timestamptz NOT NULL DEFAULT now(),
  estado                    gamificacion.estado_agregacion_enum NOT NULL DEFAULT 'PENDIENTE',
  CONSTRAINT ck_agregado_totales CHECK (
    total_usuarios >= 0 AND total_logros >= 0
    AND total_programa_completado BETWEEN 0 AND total_usuarios
    AND total_con_logros BETWEEN 0 AND total_usuarios
  )
);

-- -----------------------------------------------------------------------------
-- 8. La bitácora solo admite inserción
-- -----------------------------------------------------------------------------
REVOKE ALL ON gamificacion.bitacora FROM PUBLIC;
DO $$
DECLARE v_rol text;
BEGIN
  FOREACH v_rol IN ARRAY ARRAY['brisa_app', 'dev_backend', 'brisa_rw'] LOOP
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = v_rol) THEN
      EXECUTE format('REVOKE UPDATE, DELETE, TRUNCATE ON gamificacion.bitacora FROM %I', v_rol);
    END IF;
  END LOOP;
END
$$;

-- -----------------------------------------------------------------------------
-- 9. Datos iniciales
-- -----------------------------------------------------------------------------
INSERT INTO gamificacion.fase (codigo, orden) VALUES
  ('INICIO', 1), ('DESARROLLO', 2), ('CIERRE', 3);

INSERT INTO gamificacion.recurso (tipo, id_etapa, nombre) VALUES
  ('IMAGEN_ETAPA', 'SEMILLA', 'Brisa como semilla'),
  ('IMAGEN_ETAPA', 'BROTE', 'Brisa como brote'),
  ('IMAGEN_ETAPA', 'PLANTA_JOVEN', 'Brisa como planta joven'),
  ('IMAGEN_ETAPA', 'PLANTA_MADURA', 'Brisa como planta madura'),
  ('IMAGEN_ETAPA', 'FLORACION', 'Brisa en floración');

INSERT INTO gamificacion.recurso (tipo, orden, nombre, uso_sugerido) VALUES
  ('ACCESORIO', 1, 'Bufanda', 'Semanas difíciles, abrigo'),
  ('ACCESORIO', 2, 'Mochila pequeña', 'Inicio del camino'),
  ('ACCESORIO', 3, 'Sombrero de hoja', 'Uso general'),
  ('ACCESORIO', 4, 'Farol pequeño', 'Buscar claridad'),
  ('ACCESORIO', 5, 'Cinta con flor', 'Celebrar avances'),
  ('ACCESORIO', 6, 'Gafas redondas', 'Aprender o reflexionar'),
  ('ACCESORIO', 7, 'Capa impermeable', 'Momentos de tormenta'),
  ('ACCESORIO', 8, 'Cuaderno pequeño', 'Animar a escribir en el diario'),
  ('ACCESORIO', 9, 'Audífonos de bellota', 'Calma y respiración'),
  ('ACCESORIO', 10, 'Mariposa compañera', 'Cambios y etapas nuevas');

COMMIT;
