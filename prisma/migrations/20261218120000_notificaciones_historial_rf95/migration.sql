-- Migración: notificaciones_historial_rf95
-- Descripción: historial de notificaciones de M07 (RF-95).
--   * catalogo_evento: tipos de suceso que originan una notificación. Solo
--     catálogo: sin ocurrencias ni usuarios.
--   * historial: una fila por notificación generada, enviada o descartada, con su
--     causa. Solo se agrega; el estado, la interacción y `leida_en` evolucionan
--     bajo reglas que hace cumplir la BD.
-- Roles de BD esperados: brisa_app (aplicación), dev_backend, dba.

CREATE TYPE notificaciones.tipo_notificacion_enum AS ENUM (
  'RECORDATORIO_USO',
  'PREVENCION_RECAIDA',
  'MOTIVACIONAL',
  'ACOMPANAMIENTO_EMOCIONAL',
  'RACHA_EN_PAUSA',
  'CELEBRACION_LOGRO',
  'NUEVO_ESTUDIANTE'
);

CREATE TYPE notificaciones.estado_entrega_enum AS ENUM (
  'GENERADA',
  'PENDIENTE',
  'ENTREGADA',
  'FALLIDA',
  'EXPIRADA',
  'NO_ENVIADA',
  'CANCELADA'
);

CREATE TYPE notificaciones.canal_notificacion_enum AS ENUM ('WEB_PUSH');

CREATE TYPE notificaciones.destinatario_evento_enum AS ENUM (
  'ESTUDIANTE',
  'EQUIPO_PSICOLOGIA'
);

-- ---------------------------------------------------------------------------
-- Catálogo de eventos
-- ---------------------------------------------------------------------------
CREATE TABLE notificaciones.catalogo_evento (
  evento       varchar(40) PRIMARY KEY,
  tipo         notificaciones.tipo_notificacion_enum NOT NULL,
  destinatario notificaciones.destinatario_evento_enum NOT NULL,
  descripcion  text NOT NULL,
  -- Respaldo de la FK compuesta que obliga a que el tipo del historial sea el del evento.
  CONSTRAINT uq_catalogo_evento_evento_tipo UNIQUE (evento, tipo),
  CONSTRAINT ck_catalogo_evento_formato CHECK (evento ~ '^[A-Z][A-Z0-9_]{1,39}$'),
  -- NUEVO_ESTUDIANTE es del equipo y solo nace del registro completado.
  CONSTRAINT ck_catalogo_evento_nuevo_estudiante
    CHECK ((tipo = 'NUEVO_ESTUDIANTE') = (evento = 'REGISTRO_COMPLETADO')),
  CONSTRAINT ck_catalogo_evento_equipo
    CHECK ((tipo = 'NUEVO_ESTUDIANTE') = (destinatario = 'EQUIPO_PSICOLOGIA'))
);

INSERT INTO notificaciones.catalogo_evento (evento, tipo, destinatario, descripcion) VALUES
  ('REGISTRO_COMPLETADO', 'NUEVO_ESTUDIANTE', 'EQUIPO_PSICOLOGIA',
   'Un estudiante completó su registro (se crea la cuenta). id_evento es el id del evento de registro, nunca el del estudiante.'),
  ('INACTIVIDAD_DIARIA', 'RECORDATORIO_USO', 'ESTUDIANTE',
   'El estudiante no usó la aplicación en el día. id_evento es la fecha (YYYY-MM-DD, Colombia).');

-- ---------------------------------------------------------------------------
-- Historial
-- ---------------------------------------------------------------------------
CREATE TABLE notificaciones.historial (
  id_notificacion  uuid PRIMARY KEY,
  id_usuario       uuid NOT NULL,
  rol_destinatario usuario.rol_enum NOT NULL,
  tipo_mensaje     notificaciones.tipo_notificacion_enum NOT NULL,
  id_mensaje       uuid,
  texto            text NOT NULL,
  evento           varchar(40) NOT NULL,
  -- Identifica el suceso (una fecha, un uuid...); no es una entidad, por eso sin FK.
  id_evento        varchar(64) NOT NULL,
  destino          varchar(20),
  canal            notificaciones.canal_notificacion_enum NOT NULL DEFAULT 'WEB_PUSH',
  estado_entrega   notificaciones.estado_entrega_enum NOT NULL DEFAULT 'GENERADA',
  causa            varchar(60),
  creado_en        timestamptz NOT NULL DEFAULT clock_timestamp(),
  entregado_en     timestamptz,
  -- "Abierta" (métricas). Es independiente de leida_en.
  tipo_interaccion varchar(30),
  interaccion_en   timestamptz,
  -- "Leída en la campanita". Se guarda una sola vez y no altera las métricas.
  leida_en         timestamptz,
  CONSTRAINT fk_historial_usuario
    FOREIGN KEY (id_usuario) REFERENCES usuario.usuarios (id_usuario) ON DELETE CASCADE,
  CONSTRAINT fk_historial_mensaje
    FOREIGN KEY (id_mensaje) REFERENCES notificaciones.mensajes_notificacion (id_mensaje),
  CONSTRAINT fk_historial_evento_tipo
    FOREIGN KEY (evento, tipo_mensaje)
    REFERENCES notificaciones.catalogo_evento (evento, tipo),
  CONSTRAINT uq_historial_usuario_evento
    UNIQUE (id_usuario, evento, id_evento),
  CONSTRAINT ck_historial_texto CHECK (btrim(texto) <> ''),
  CONSTRAINT ck_historial_id_evento CHECK (btrim(id_evento) <> ''),
  CONSTRAINT ck_historial_destino
    CHECK (destino IS NULL OR destino IN ('CHAT', 'DIARIO', 'GAMIFICACION')),
  CONSTRAINT ck_historial_causa_formato
    CHECK (causa IS NULL OR causa ~ '^[A-Z][A-Z0-9_]{1,59}$'),
  CONSTRAINT ck_historial_causa_obligatoria
    CHECK (estado_entrega NOT IN ('FALLIDA', 'EXPIRADA', 'NO_ENVIADA', 'CANCELADA')
           OR causa IS NOT NULL),
  CONSTRAINT ck_historial_entregado
    CHECK ((estado_entrega = 'ENTREGADA') = (entregado_en IS NOT NULL)),
  CONSTRAINT ck_historial_interaccion
    CHECK ((tipo_interaccion IS NULL) = (interaccion_en IS NULL)
           AND (tipo_interaccion IS NULL OR estado_entrega = 'ENTREGADA'))
);

CREATE INDEX ix_historial_usuario_fecha
  ON notificaciones.historial (id_usuario, creado_en DESC);
CREATE INDEX ix_historial_fecha
  ON notificaciones.historial (creado_en);

-- ---------------------------------------------------------------------------
-- Reglas del historial
-- ---------------------------------------------------------------------------
CREATE FUNCTION notificaciones.fn_historial_validar_insercion()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_destinatario notificaciones.destinatario_evento_enum;
  v_rol usuario.rol_enum;
BEGIN
  IF NEW.estado_entrega NOT IN ('GENERADA', 'PENDIENTE', 'NO_ENVIADA') THEN
    RAISE EXCEPTION 'Una notificación nace GENERADA, PENDIENTE o NO_ENVIADA'
      USING ERRCODE = 'NT422';
  END IF;
  IF NEW.leida_en IS NOT NULL OR NEW.tipo_interaccion IS NOT NULL THEN
    RAISE EXCEPTION 'Una notificación nueva no puede nacer leída ni con interacción'
      USING ERRCODE = 'NT422';
  END IF;

  -- El rol guardado debe ser el real del usuario.
  SELECT rol INTO v_rol FROM usuario.usuarios WHERE id_usuario = NEW.id_usuario;
  IF NOT FOUND OR v_rol IS DISTINCT FROM NEW.rol_destinatario THEN
    RAISE EXCEPTION 'El rol_destinatario no corresponde al usuario'
      USING ERRCODE = 'NT422';
  END IF;

  SELECT destinatario INTO v_destinatario
    FROM notificaciones.catalogo_evento WHERE evento = NEW.evento;
  IF v_destinatario = 'ESTUDIANTE' AND NEW.rol_destinatario <> 'ESTUDIANTE' THEN
    RAISE EXCEPTION 'El evento % es para estudiantes', NEW.evento USING ERRCODE = 'NT422';
  END IF;
  IF v_destinatario = 'EQUIPO_PSICOLOGIA'
     AND NEW.rol_destinatario NOT IN ('ADMINISTRATIVO', 'COORDINADOR_PSI') THEN
    RAISE EXCEPTION 'El evento % es para el equipo de psicología', NEW.evento
      USING ERRCODE = 'NT422';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER trg_historial_validar_insercion
  BEFORE INSERT ON notificaciones.historial
  FOR EACH ROW EXECUTE FUNCTION notificaciones.fn_historial_validar_insercion();

CREATE FUNCTION notificaciones.fn_historial_validar_cambio()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- Los datos de origen no se modifican.
  IF NEW.id_notificacion IS DISTINCT FROM OLD.id_notificacion
     OR NEW.id_usuario IS DISTINCT FROM OLD.id_usuario
     OR NEW.rol_destinatario IS DISTINCT FROM OLD.rol_destinatario
     OR NEW.tipo_mensaje IS DISTINCT FROM OLD.tipo_mensaje
     OR NEW.id_mensaje IS DISTINCT FROM OLD.id_mensaje
     OR NEW.texto IS DISTINCT FROM OLD.texto
     OR NEW.evento IS DISTINCT FROM OLD.evento
     OR NEW.id_evento IS DISTINCT FROM OLD.id_evento
     OR NEW.destino IS DISTINCT FROM OLD.destino
     OR NEW.canal IS DISTINCT FROM OLD.canal
     OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
    RAISE EXCEPTION 'Los datos de origen de una notificación no se modifican'
      USING ERRCODE = 'NT409';
  END IF;

  IF NEW.estado_entrega IS DISTINCT FROM OLD.estado_entrega AND NOT (
       (OLD.estado_entrega = 'GENERADA'
          AND NEW.estado_entrega IN ('PENDIENTE', 'NO_ENVIADA', 'CANCELADA'))
    OR (OLD.estado_entrega = 'PENDIENTE'
          AND NEW.estado_entrega IN ('ENTREGADA', 'FALLIDA', 'EXPIRADA', 'CANCELADA'))
  ) THEN
    RAISE EXCEPTION 'Cambio de estado no válido: % a %', OLD.estado_entrega, NEW.estado_entrega
      USING ERRCODE = 'NT409';
  END IF;

  -- Causa y entrega solo se escriben mientras el estado aún puede cambiar.
  IF OLD.estado_entrega NOT IN ('GENERADA', 'PENDIENTE')
     AND (NEW.causa IS DISTINCT FROM OLD.causa
          OR NEW.entregado_en IS DISTINCT FROM OLD.entregado_en) THEN
    RAISE EXCEPTION 'La causa y la entrega no cambian en un estado final'
      USING ERRCODE = 'NT409';
  END IF;

  IF (OLD.tipo_interaccion IS NOT NULL OR OLD.interaccion_en IS NOT NULL)
     AND (NEW.tipo_interaccion IS DISTINCT FROM OLD.tipo_interaccion
          OR NEW.interaccion_en IS DISTINCT FROM OLD.interaccion_en) THEN
    RAISE EXCEPTION 'La interacción se guarda una sola vez' USING ERRCODE = 'NT409';
  END IF;

  IF OLD.leida_en IS NOT NULL AND NEW.leida_en IS DISTINCT FROM OLD.leida_en THEN
    RAISE EXCEPTION 'leida_en se guarda una sola vez' USING ERRCODE = 'NT409';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER trg_historial_validar_cambio
  BEFORE UPDATE ON notificaciones.historial
  FOR EACH ROW EXECUTE FUNCTION notificaciones.fn_historial_validar_cambio();

-- ---------------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------------
REVOKE ALL ON notificaciones.historial FROM PUBLIC;
REVOKE ALL ON notificaciones.catalogo_evento FROM PUBLIC;

DO $$
DECLARE
  v_rol text;
BEGIN
  FOREACH v_rol IN ARRAY ARRAY['brisa_app', 'dev_backend', 'brisa_rw'] LOOP
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = v_rol) THEN
      EXECUTE format('GRANT USAGE ON SCHEMA notificaciones TO %I', v_rol);
      EXECUTE format('GRANT SELECT ON notificaciones.catalogo_evento TO %I', v_rol);
      -- El historial no se borra: es evidencia de trazabilidad.
      EXECUTE format('GRANT SELECT, INSERT ON notificaciones.historial TO %I', v_rol);
      EXECUTE format('GRANT UPDATE (estado_entrega, causa, entregado_en, tipo_interaccion, interaccion_en, leida_en) ON notificaciones.historial TO %I', v_rol);
    END IF;
  END LOOP;

  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'dba') THEN
    GRANT ALL ON notificaciones.historial, notificaciones.catalogo_evento TO dba;
  END IF;
END
$$;
