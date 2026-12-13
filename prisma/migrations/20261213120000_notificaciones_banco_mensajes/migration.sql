-- Migración: notificaciones_banco_mensajes
-- Descripción: banco de mensajes y términos restringidos de M07
--   (RF-84, RF-85 y RF-86).
-- Roles de BD esperados: brisa_app, dev_backend, brisa_rw, dba.

CREATE TYPE notificaciones.tipo_mensaje_enum AS ENUM (
  'RECORDATORIO_USO',
  'PREVENCION_RECAIDA',
  'MOTIVACIONAL',
  'ACOMPANAMIENTO_EMOCIONAL',
  'RACHA_EN_PAUSA',
  'CELEBRACION_LOGRO'
);
CREATE TYPE notificaciones.estado_mensaje_enum AS ENUM ('ACTIVO', 'INACTIVO');
CREATE TYPE notificaciones.momento_entrega_enum AS ENUM (
  'MANANA',
  'TARDE',
  'NOCHE',
  'FIN_DE_SEMANA'
);

-- Los mensajes no se borran: el historial (RF-95) los referenciará.
CREATE TABLE notificaciones.mensajes_notificacion (
  id_mensaje      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo            notificaciones.tipo_mensaje_enum NOT NULL,
  -- El límite de 160 caracteres lo aplica el dominio; aquí hay holgura.
  contenido       varchar(320) NOT NULL,
  estado          notificaciones.estado_mensaje_enum NOT NULL DEFAULT 'INACTIVO',
  momentos        notificaciones.momento_entrega_enum[] NOT NULL DEFAULT '{}',
  validado_en     timestamptz,
  creado_en       timestamptz NOT NULL DEFAULT clock_timestamp(),
  creado_por      uuid NOT NULL,
  actualizado_en  timestamptz NOT NULL DEFAULT clock_timestamp(),
  actualizado_por uuid NOT NULL,
  CONSTRAINT fk_mensajes_notificacion_creado_por
    FOREIGN KEY (creado_por) REFERENCES usuario.usuarios (id_usuario),
  CONSTRAINT fk_mensajes_notificacion_actualizado_por
    FOREIGN KEY (actualizado_por) REFERENCES usuario.usuarios (id_usuario),
  CONSTRAINT ck_mensajes_notificacion_contenido
    CHECK (btrim(contenido) <> ''),
  CONSTRAINT ck_mensajes_notificacion_activo
    CHECK (estado = 'INACTIVO'
           OR (cardinality(momentos) > 0 AND validado_en IS NOT NULL))
);

CREATE INDEX ix_mensajes_notificacion_tipo_estado
  ON notificaciones.mensajes_notificacion (tipo, estado);

CREATE TABLE notificaciones.terminos_restringidos (
  normalizado varchar(120) PRIMARY KEY,
  termino     varchar(120) NOT NULL,
  posicion    integer NOT NULL
);

-- Fila única: quién y cuándo cambió la lista. Sirve además de candado para
-- que no se active un mensaje contra una lista que se está reemplazando.
CREATE TABLE notificaciones.configuracion_terminos (
  unica           boolean PRIMARY KEY DEFAULT true,
  actualizado_en  timestamptz NOT NULL DEFAULT now(),
  actualizado_por uuid,
  CONSTRAINT ck_configuracion_terminos_unica CHECK (unica),
  CONSTRAINT fk_configuracion_terminos_usuario
    FOREIGN KEY (actualizado_por) REFERENCES usuario.usuarios (id_usuario)
);

INSERT INTO notificaciones.configuracion_terminos DEFAULT VALUES;

-- Lista inicial: psicología la revisa desde la pantalla de RF-138.
INSERT INTO notificaciones.terminos_restringidos (normalizado, termino, posicion)
SELECT termino, termino, posicion
FROM unnest(ARRAY[
  'vape', 'vapes', 'vapeo', 'vapear', 'vapeando', 'vapeador', 'vaper', 'vapers',
  'cigarrillo', 'cigarrillos', 'cigarro', 'fumar', 'fumando', 'nicotina',
  'pod', 'pods'
]) WITH ORDINALITY AS semilla(termino, posicion);

REVOKE ALL ON ALL TABLES IN SCHEMA notificaciones FROM PUBLIC;

DO $$
DECLARE
  v_rol text;
BEGIN
  FOREACH v_rol IN ARRAY ARRAY['brisa_app', 'dev_backend', 'brisa_rw'] LOOP
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = v_rol) THEN
      EXECUTE format('GRANT USAGE ON SCHEMA notificaciones TO %I', v_rol);
      EXECUTE format('GRANT SELECT, INSERT ON notificaciones.mensajes_notificacion TO %I', v_rol);
      EXECUTE format('GRANT UPDATE (tipo, contenido, estado, momentos, validado_en, actualizado_en, actualizado_por) ON notificaciones.mensajes_notificacion TO %I', v_rol);
      EXECUTE format('GRANT SELECT, INSERT, DELETE ON notificaciones.terminos_restringidos TO %I', v_rol);
      EXECUTE format('GRANT SELECT, UPDATE ON notificaciones.configuracion_terminos TO %I', v_rol);
    END IF;
  END LOOP;

  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'dba') THEN
    GRANT ALL ON ALL TABLES IN SCHEMA notificaciones TO dba;
  END IF;
END
$$;
