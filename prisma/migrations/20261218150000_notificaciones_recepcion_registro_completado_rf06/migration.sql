BEGIN;

-- Recepción interna de M01. No forma parte del historial visible al equipo.
-- Una reserva temporal permite reanudar un fallo sin duplicar el historial.
CREATE TABLE notificaciones.registros_completados_recibidos (
  id_evento_registro uuid PRIMARY KEY,
  id_usuario_estudiante uuid NOT NULL UNIQUE
    REFERENCES usuario.usuarios (id_usuario) ON DELETE CASCADE,
  fecha_registro_completo timestamptz NOT NULL,
  recibido_en timestamptz NOT NULL DEFAULT clock_timestamp(),
  id_reserva uuid,
  reserva_hasta timestamptz,
  procesado_en timestamptz,
  CONSTRAINT ck_registro_completado_reserva CHECK (
    (id_reserva IS NULL) = (reserva_hasta IS NULL)
    AND (procesado_en IS NULL OR id_reserva IS NULL)
  )
);

REVOKE ALL ON notificaciones.registros_completados_recibidos FROM PUBLIC;

DO $$
DECLARE
  v_rol text;
BEGIN
  FOREACH v_rol IN ARRAY ARRAY['brisa_app', 'dev_backend', 'brisa_rw'] LOOP
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = v_rol) THEN
      EXECUTE format('GRANT USAGE ON SCHEMA notificaciones TO %I', v_rol);
      EXECUTE format('GRANT SELECT, INSERT ON notificaciones.registros_completados_recibidos TO %I', v_rol);
      EXECUTE format('GRANT UPDATE (id_reserva, reserva_hasta, procesado_en) ON notificaciones.registros_completados_recibidos TO %I', v_rol);
    END IF;
  END LOOP;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'dba') THEN
    GRANT ALL ON notificaciones.registros_completados_recibidos TO dba;
  END IF;
END
$$;

COMMIT;
