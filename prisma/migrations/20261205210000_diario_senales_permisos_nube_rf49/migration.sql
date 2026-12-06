-- RF-49 lee una señal estructurada de M-03 sin exponer el valor clínico a Diario.
CREATE VIEW chat.v_consumos_reportados_diario AS
SELECT id_usuario, id_interaccion, fecha_registro
FROM chat.variables_etiquetadas
WHERE codigo_variable = 'FRECUENCIA_VAPEO'
  AND valor @? '$ ? (@.type() == "number" && @ > 0)';

REVOKE ALL ON chat.v_consumos_reportados_diario FROM PUBLIC;
GRANT SELECT ON chat.v_consumos_reportados_diario TO dev_backend;

DO $$
DECLARE rol text;
BEGIN
  FOREACH rol IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = rol) THEN
      EXECUTE format('REVOKE ALL ON chat.v_consumos_reportados_diario FROM %I', rol);
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'brisa_rw') THEN
    GRANT SELECT ON chat.v_consumos_reportados_diario TO brisa_rw;
  END IF;
END $$;

-- Lecturas para las señales de chat, unidad vigente e inactividad.
GRANT SELECT (id_usuario, id_sesion, id_evento, tipo_evento, "timestamp")
  ON chat.eventos_seguimiento TO dev_backend;
GRANT SELECT (id_cronograma_usuario, id_usuario, id_cronograma, fecha_inicio_usuario)
  ON cronograma.cronogramas_usuario TO dev_backend;
GRANT SELECT (id_cronograma_usuario, fecha_inicio_pausa, fecha_fin_pausa, estado_pausa)
  ON cronograma.pausas_administrativas TO dev_backend;
GRANT EXECUTE ON FUNCTION cronograma.fn_ubicacion_temporal_usuario(uuid, timestamptz)
  TO dev_backend;

-- Columnas utilizadas por la autenticación de sesión y por el PATCH de respuesta.
GRANT SELECT (id_sesion, id_usuario, token_hash, csrf_token_hash, alcance_sesion,
              fecha_inicio_sesion, fecha_ultima_interaccion, limite_inactividad_minutos,
              estado_aplicacion, activa, fecha_cierre_sesion, motivo_cierre),
      UPDATE (fecha_ultima_interaccion, estado_aplicacion, activa, fecha_cierre_sesion, motivo_cierre)
  ON usuario.sesiones TO dev_backend;
