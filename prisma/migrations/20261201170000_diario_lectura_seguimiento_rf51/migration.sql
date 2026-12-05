-- Permisos de lectura requeridos por RF-51 con el rol de ejecución del backend.
GRANT SELECT (id_modulo, codigo_modulo, nombre_modulo, activo)
  ON cronograma.modulos_sistema TO dev_backend;
GRANT SELECT (id_usuario, fecha_inicio_usuario)
  ON cronograma.cronogramas_usuario TO dev_backend;
GRANT SELECT (id_consentimiento, vigente)
  ON usuario.consentimientos TO dev_backend;
