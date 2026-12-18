-- Migración: notificaciones_preferencia_rf96
-- Descripción: preferencia de notificaciones del usuario (RF-96 v1.3, HU #582).
--   * preferencias_usuario: estado vigente. Sin fila = notificaciones activas.
--   * preferencias_historial: cada cambio con su fecha y las notificaciones
--     canceladas; solo se agrega, para saber en qué periodos estuvo desactivada.
--   * envios_push: nuevo estado CANCELADA para la cola técnica.
-- Roles de BD esperados: brisa_app (aplicación), dev_backend, dba.

-- El valor nuevo se usa solo en tiempo de ejecución, no dentro de esta migración.
ALTER TYPE notificaciones.estado_envio_push_enum ADD VALUE IF NOT EXISTS 'CANCELADA';

CREATE TABLE notificaciones.preferencias_usuario (
  id_usuario     uuid PRIMARY KEY,
  activas        boolean NOT NULL,
  actualizado_en timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT fk_preferencias_usuario_usuario
    FOREIGN KEY (id_usuario) REFERENCES usuario.usuarios (id_usuario) ON DELETE CASCADE
);

CREATE TABLE notificaciones.preferencias_historial (
  id_cambio   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  id_usuario  uuid NOT NULL,
  activas     boolean NOT NULL,
  canceladas  integer NOT NULL DEFAULT 0,
  cambiado_en timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT fk_preferencias_historial_usuario
    FOREIGN KEY (id_usuario) REFERENCES usuario.usuarios (id_usuario) ON DELETE CASCADE,
  CONSTRAINT ck_preferencias_historial_canceladas CHECK (canceladas >= 0),
  -- Encender nunca cancela nada.
  CONSTRAINT ck_preferencias_historial_encendido CHECK (activas = false OR canceladas = 0)
);

CREATE INDEX ix_preferencias_historial_usuario_fecha
  ON notificaciones.preferencias_historial (id_usuario, cambiado_en DESC);

REVOKE ALL ON notificaciones.preferencias_usuario FROM PUBLIC;
REVOKE ALL ON notificaciones.preferencias_historial FROM PUBLIC;

DO $$
DECLARE
  v_rol text;
BEGIN
  FOREACH v_rol IN ARRAY ARRAY['brisa_app', 'dev_backend', 'brisa_rw'] LOOP
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = v_rol) THEN
      EXECUTE format('GRANT USAGE ON SCHEMA notificaciones TO %I', v_rol);
      EXECUTE format('GRANT SELECT, INSERT ON notificaciones.preferencias_usuario TO %I', v_rol);
      EXECUTE format('GRANT UPDATE (activas, actualizado_en) ON notificaciones.preferencias_usuario TO %I', v_rol);
      -- El historial de cambios no se modifica ni se borra: es evidencia.
      EXECUTE format('GRANT SELECT, INSERT ON notificaciones.preferencias_historial TO %I', v_rol);
    END IF;
  END LOOP;

  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'dba') THEN
    GRANT ALL ON notificaciones.preferencias_usuario,
                 notificaciones.preferencias_historial TO dba;
  END IF;
END
$$;
