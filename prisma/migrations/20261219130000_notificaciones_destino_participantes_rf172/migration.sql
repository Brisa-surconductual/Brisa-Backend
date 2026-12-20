-- Migración: notificaciones_destino_participantes_rf172
-- Descripción: aviso al equipo por nuevo estudiante (RF-172, HU-25).
--   * historial admite el destino PARTICIPANTES (gestión de participantes, RF-125).
--   * brisa_app puede obtener o generar el código de participante que va en el texto.

ALTER TABLE notificaciones.historial DROP CONSTRAINT ck_historial_destino;
ALTER TABLE notificaciones.historial ADD CONSTRAINT ck_historial_destino
  CHECK (destino IS NULL OR destino IN ('CHAT', 'DIARIO', 'GAMIFICACION', 'PARTICIPANTES'));

-- fn_obtener_codigo_participante no es SECURITY DEFINER: necesita los permisos
-- de quien la llama sobre la tabla de seudónimos (solo lectura e inserción).
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'brisa_app') THEN
    GRANT USAGE ON SCHEMA administrativo TO brisa_app;
    GRANT SELECT, INSERT ON administrativo.seudonimos_participante TO brisa_app;
    GRANT EXECUTE ON FUNCTION administrativo.fn_obtener_codigo_participante(uuid) TO brisa_app;
  END IF;
END
$$;
