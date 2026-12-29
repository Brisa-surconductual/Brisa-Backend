-- RF-105 y RF-114: M-04 comprueba si el cronograma de un capítulo ya está activo.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'brisa_app') THEN
    GRANT SELECT (id_cronograma, estado) ON cronograma.cronogramas TO brisa_app;
  END IF;
END $$;
