-- La vista del diario verifica el consentimiento con los permisos del rol de ejecución.
GRANT SELECT (id_consentimiento, vigente) ON usuario.consentimientos TO dev_backend;
