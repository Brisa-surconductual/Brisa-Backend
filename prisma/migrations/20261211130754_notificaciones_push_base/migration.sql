-- Migración: notificaciones_push_base
-- Descripción: infraestructura de entrega push de M07 (parte técnica de RF-94).
--   * suscripciones_push: suscripciones Web Push por usuario (varias por usuario).
--   * envios_push: cola de entrega con TTL, reintentos e idempotencia por
--     id_notificacion. No es el historial de RF-95.
-- Roles de BD esperados: dev_backend (aplicación), dba.

CREATE SCHEMA IF NOT EXISTS notificaciones;

CREATE TYPE notificaciones.estado_envio_push_enum AS ENUM (
  'PENDIENTE',
  'EN_PROCESO',
  'ENTREGADA',
  'FALLIDA',
  'EXPIRADA'
);

CREATE TABLE notificaciones.suscripciones_push (
  id_suscripcion         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  id_usuario             uuid NOT NULL,
  endpoint               text NOT NULL,
  p256dh                 text NOT NULL,
  auth                   text NOT NULL,
  agente_usuario         varchar(255),
  creada_en              timestamptz NOT NULL DEFAULT now(),
  ultima_verificacion_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_suscripciones_push_usuario
    FOREIGN KEY (id_usuario) REFERENCES usuario.usuarios (id_usuario) ON DELETE CASCADE,
  CONSTRAINT uq_suscripciones_push_endpoint UNIQUE (endpoint),
  CONSTRAINT ck_suscripciones_push_endpoint
    CHECK (endpoint LIKE 'https://%' AND char_length(endpoint) <= 2048)
);

CREATE INDEX ix_suscripciones_push_usuario
  ON notificaciones.suscripciones_push (id_usuario);

CREATE TABLE notificaciones.envios_push (
  id_envio           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  id_notificacion    uuid NOT NULL,
  id_usuario         uuid NOT NULL,
  payload            jsonb NOT NULL,
  urgencia           varchar(10) NOT NULL DEFAULT 'normal',
  topic              varchar(32),
  expira_en          timestamptz NOT NULL,
  estado             notificaciones.estado_envio_push_enum NOT NULL DEFAULT 'PENDIENTE',
  intentos           integer NOT NULL DEFAULT 0,
  proximo_intento_en timestamptz NOT NULL DEFAULT now(),
  causa              varchar(60),
  ultimo_error       text,
  creado_en          timestamptz NOT NULL DEFAULT now(),
  entregado_en       timestamptz,
  CONSTRAINT fk_envios_push_usuario
    FOREIGN KEY (id_usuario) REFERENCES usuario.usuarios (id_usuario) ON DELETE CASCADE,
  CONSTRAINT uq_envios_push_notificacion UNIQUE (id_notificacion),
  CONSTRAINT ck_envios_push_urgencia
    CHECK (urgencia IN ('very-low', 'low', 'normal', 'high')),
  CONSTRAINT ck_envios_push_intentos CHECK (intentos >= 0)
);

-- Solo los envíos aún por procesar entran al índice del procesador.
CREATE INDEX ix_envios_push_pendientes
  ON notificaciones.envios_push (proximo_intento_en)
  WHERE estado IN ('PENDIENTE', 'EN_PROCESO');

REVOKE ALL ON SCHEMA notificaciones FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA notificaciones FROM PUBLIC;

DO $$
DECLARE
  v_rol text;
BEGIN
  FOREACH v_rol IN ARRAY ARRAY['dev_backend', 'brisa_rw'] LOOP
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = v_rol) THEN
      EXECUTE format('GRANT USAGE ON SCHEMA notificaciones TO %I', v_rol);
      EXECUTE format('GRANT SELECT, INSERT, DELETE ON notificaciones.suscripciones_push TO %I', v_rol);
      EXECUTE format('GRANT UPDATE (id_usuario, p256dh, auth, agente_usuario, ultima_verificacion_en) ON notificaciones.suscripciones_push TO %I', v_rol);
      -- El envío nunca se borra: queda como evidencia técnica de la entrega.
      EXECUTE format('GRANT SELECT, INSERT ON notificaciones.envios_push TO %I', v_rol);
      EXECUTE format('GRANT UPDATE (estado, intentos, proximo_intento_en, causa, ultimo_error, entregado_en) ON notificaciones.envios_push TO %I', v_rol);
    END IF;
  END LOOP;

  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'dba') THEN
    GRANT USAGE ON SCHEMA notificaciones TO dba;
    GRANT ALL ON ALL TABLES IN SCHEMA notificaciones TO dba;
  END IF;
END
$$;
