-- Migración: notificaciones_parametros
-- Descripción: configuración global de envío de M07 (RF-87, RF-88 y RF-89).
-- Roles de BD esperados: brisa_app, dev_backend, brisa_rw, dba.

-- Una fila por parámetro. Sirve además de candado al guardar.
CREATE TABLE notificaciones.parametros_notificacion (
  tipo            varchar(30) PRIMARY KEY,
  valor           jsonb NOT NULL,
  actualizado_en  timestamptz NOT NULL DEFAULT now(),
  actualizado_por uuid,
  CONSTRAINT ck_parametros_notificacion_tipo
    CHECK (tipo IN ('LIMITE_DIARIO', 'INTERVALO_MINIMO', 'FRANJAS_HORARIAS')),
  CONSTRAINT fk_parametros_notificacion_usuario
    FOREIGN KEY (actualizado_por) REFERENCES usuario.usuarios (id_usuario)
);

-- Valores iniciales de RF-87, RF-88 y RF-89.
INSERT INTO notificaciones.parametros_notificacion (tipo, valor) VALUES
  ('LIMITE_DIARIO', '{"dias_habiles": 2, "fines_semana": 3}'),
  ('INTERVALO_MINIMO', '{"horas": 3}'),
  ('FRANJAS_HORARIAS', '[
    {"segmento": "MANANA", "hora_inicio": "07:00", "hora_fin": "11:59",
     "habilitada_dias_habiles": true, "habilitada_fines_semana": true},
    {"segmento": "TARDE", "hora_inicio": "12:00", "hora_fin": "17:59",
     "habilitada_dias_habiles": true, "habilitada_fines_semana": true},
    {"segmento": "NOCHE", "hora_inicio": "18:00", "hora_fin": "21:59",
     "habilitada_dias_habiles": true, "habilitada_fines_semana": true}
  ]');

REVOKE ALL ON notificaciones.parametros_notificacion FROM PUBLIC;

DO $$
DECLARE
  v_rol text;
BEGIN
  FOREACH v_rol IN ARRAY ARRAY['brisa_app', 'dev_backend', 'brisa_rw'] LOOP
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = v_rol) THEN
      EXECUTE format('GRANT USAGE ON SCHEMA notificaciones TO %I', v_rol);
      EXECUTE format('GRANT SELECT ON notificaciones.parametros_notificacion TO %I', v_rol);
      EXECUTE format('GRANT UPDATE (valor, actualizado_en, actualizado_por) ON notificaciones.parametros_notificacion TO %I', v_rol);
    END IF;
  END LOOP;

  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'dba') THEN
    GRANT ALL ON notificaciones.parametros_notificacion TO dba;
  END IF;
END
$$;
