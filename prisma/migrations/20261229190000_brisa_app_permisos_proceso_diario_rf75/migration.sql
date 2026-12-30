-- RF-75: permisos que el proceso diario y el barrido de chat necesitan como brisa_app.
-- En la base de desarrollo se habían dado a mano; sin ellos, una base creada solo desde
-- las migraciones falla con "permission denied". De las entradas del diario solo se
-- conceden las columnas que usan las consultas, nunca el contenido.
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'brisa_app') THEN
    GRANT SELECT ON cronograma.cronogramas, cronograma.modulos_sistema TO brisa_app;

    GRANT SELECT (id_sesion, modalidad_activa) ON chat.sesiones TO brisa_app;
    GRANT SELECT ON chat.estado_sesiones TO brisa_app;
    GRANT EXECUTE ON FUNCTION
      chat.fn_unidades_con_sesion_programada(uuid[]),
      chat.fn_cierres_regulares_programados(uuid, timestamptz, timestamptz)
      TO brisa_app;

    GRANT SELECT (consentimiento_aceptado, id_consentimiento) ON usuario.usuarios TO brisa_app;
    GRANT SELECT (id_consentimiento, vigente) ON usuario.consentimientos TO brisa_app;

    GRANT USAGE ON SCHEMA diario TO brisa_app;
    GRANT SELECT (id_usuario, fecha_local, fecha_hora_registro) ON diario.entradas TO brisa_app;
    GRANT SELECT ON diario.metricas_actividad_usuario, diario.metricas_actividad_semanal TO brisa_app;
    GRANT INSERT ON diario.auditoria_entradas TO brisa_app;
    GRANT EXECUTE ON FUNCTION
      diario.consentimiento_vigente(uuid),
      diario.indice_actividad_binaria(uuid, date, date),
      diario.estado_vigencia_metricas(uuid),
      diario.listar_metricas_semanales(uuid)
      TO brisa_app;

    -- Un GRANT hecho por quien no es dueño del objeto se omite con un aviso, sin error:
    -- se comprueba que los permisos quedaron para que no falle en silencio.
    IF NOT (
      has_table_privilege('brisa_app', 'cronograma.cronogramas', 'SELECT')
      AND has_table_privilege('brisa_app', 'cronograma.modulos_sistema', 'SELECT')
      AND has_column_privilege('brisa_app', 'chat.sesiones', 'id_sesion', 'SELECT')
      AND has_column_privilege('brisa_app', 'chat.sesiones', 'modalidad_activa', 'SELECT')
      AND has_table_privilege('brisa_app', 'chat.estado_sesiones', 'SELECT')
      AND has_function_privilege('brisa_app', 'chat.fn_unidades_con_sesion_programada(uuid[])', 'EXECUTE')
      AND has_function_privilege('brisa_app', 'chat.fn_cierres_regulares_programados(uuid, timestamptz, timestamptz)', 'EXECUTE')
      AND has_column_privilege('brisa_app', 'usuario.usuarios', 'consentimiento_aceptado', 'SELECT')
      AND has_column_privilege('brisa_app', 'usuario.usuarios', 'id_consentimiento', 'SELECT')
      AND has_column_privilege('brisa_app', 'usuario.consentimientos', 'id_consentimiento', 'SELECT')
      AND has_column_privilege('brisa_app', 'usuario.consentimientos', 'vigente', 'SELECT')
      AND has_schema_privilege('brisa_app', 'diario', 'USAGE')
      AND has_column_privilege('brisa_app', 'diario.entradas', 'id_usuario', 'SELECT')
      AND has_column_privilege('brisa_app', 'diario.entradas', 'fecha_local', 'SELECT')
      AND has_column_privilege('brisa_app', 'diario.entradas', 'fecha_hora_registro', 'SELECT')
      AND has_table_privilege('brisa_app', 'diario.metricas_actividad_usuario', 'SELECT')
      AND has_table_privilege('brisa_app', 'diario.metricas_actividad_semanal', 'SELECT')
      AND has_table_privilege('brisa_app', 'diario.auditoria_entradas', 'INSERT')
      AND has_function_privilege('brisa_app', 'diario.consentimiento_vigente(uuid)', 'EXECUTE')
      AND has_function_privilege('brisa_app', 'diario.indice_actividad_binaria(uuid, date, date)', 'EXECUTE')
      AND has_function_privilege('brisa_app', 'diario.estado_vigencia_metricas(uuid)', 'EXECUTE')
      AND has_function_privilege('brisa_app', 'diario.listar_metricas_semanales(uuid)', 'EXECUTE')
    ) THEN
      RAISE EXCEPTION 'RF-75: brisa_app quedó sin algún permiso. Ejecute la migración con el dueño de los objetos.';
    END IF;
  END IF;
END
$$;
