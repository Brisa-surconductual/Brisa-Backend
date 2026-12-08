-- La historia propia requiere autenticación incluso en una sesión limitada.
GRANT SELECT ON usuario.consentimientos TO dev_backend;
GRANT SELECT, INSERT ON usuario.sesiones TO dev_backend;
GRANT UPDATE (
  activa, fecha_cierre_sesion, motivo_cierre, fecha_ultima_interaccion,
  estado_aplicacion, csrf_token_hash
) ON usuario.sesiones TO dev_backend;

GRANT UPDATE (
  id_consentimiento, consentimiento_aceptado, registro_consumo_aceptado,
  estado_registro, fecha_actualizacion
) ON usuario.usuarios TO dev_backend;
