-- Migración: limpiar_datos_operativos
-- Descripción: deja la base sin datos de uso. Conserva solo:
--   · usuario.usuarios, usuario.consentimientos y la línea base del usuario
--     (usuario.linea_base, usuario.linea_base_historial: sin ella un
--     estudiante con registro completo no puede recibir cronograma).
--   · Catálogos y parámetros sembrados por migraciones o por administración.
-- Todo lo demás se vacía con TRUNCATE (sin CASCADE: si una tabla conservada
-- apuntara a una vaciada, la migración falla en vez de borrarla).
-- TRUNCATE no dispara los triggers de fila que hacen inmutables algunas
-- tablas; los triggers que bloquean TRUNCATE se apagan solo durante el
-- vaciado y se vuelven a encender.

DO $$
DECLARE
  bloqueos text[][] := ARRAY[
    ['administrativo.bitacora_auditoria', 'trg_bitacora_no_truncate'],
    ['diario.entradas', 'trg_entradas_no_truncate'],
    ['diario.entradas_contenido', 'trg_contenido_no_truncate'],
    ['diario.auditoria_entradas', 'trg_auditoria_no_truncate'],
    ['seguimiento.variables_sesion', 'trg_variables_sesion_no_truncate'],
    ['seguimiento.entradas_diario', 'trg_entradas_diario_no_truncate'],
    ['seguimiento.sesiones_chat', 'trg_sesiones_chat_no_truncate'],
    ['seguimiento.episodios_craving', 'trg_episodios_craving_no_truncate'],
    ['seguimiento.puntajes_progreso', 'trg_puntajes_progreso_no_truncate'],
    ['seguimiento.niveles_progreso', 'trg_niveles_progreso_no_truncate'],
    ['seguimiento.hitos_logro', 'trg_hitos_logro_no_truncate'],
    ['seguimiento.retroalimentaciones', 'trg_retroalimentaciones_no_truncate'],
    ['seguimiento.cierres_unidad', 'trg_cierres_unidad_no_truncate'],
    ['seguimiento.bitacora_recalculo', 'trg_bitacora_recalculo_no_truncate'],
    ['seguimiento.senales_racha', 'trg_senales_racha_no_truncate'],
    ['seguimiento.accesos_denegados', 'trg_accesos_denegados_no_truncate'],
    ['seguimiento.tendencias_consumo', 'trg_tendencias_consumo_no_truncate'],
    ['seguimiento.adherencia_global', 'trg_adherencia_global_no_truncate'],
    ['seguimiento.inactividad', 'trg_inactividad_no_truncate']
  ];
  i int;
BEGIN
  FOR i IN 1 .. array_length(bloqueos, 1) LOOP
    EXECUTE format('ALTER TABLE %s DISABLE TRIGGER %I', bloqueos[i][1], bloqueos[i][2]);
  END LOOP;

  TRUNCATE TABLE
    -- administrativo
    administrativo.alertas_gestion_admin,
    administrativo.autorizaciones_transicion_modalidad,
    administrativo.bitacora_auditoria,
    administrativo.cohorte_participantes,
    administrativo.cohorte_participantes_historial,
    administrativo.cohortes,
    administrativo.permisos_acceso_individual,
    administrativo.reportes_periodicos,
    administrativo.seudonimos_participante,
    administrativo.snapshots_vista,
    -- chat
    chat.auditoria_arboles,
    chat.estado_sesiones,
    chat.eventos_seguimiento,
    chat.eventos_sincronizacion,
    chat.exportaciones,
    chat.flujo_conversacion,
    chat.historial_nodos,
    chat.interacciones,
    chat.intervenciones_sos,
    chat.nodos,
    chat.perfil_clinico,
    chat.punto_control,
    chat.registro_errores,
    chat.reglas_nodos,
    chat.reglas_validaciones,
    chat.respuestas,
    chat.sesiones,
    chat.sincronizaciones,
    chat.variables_etiquetadas,
    -- cronograma
    cronograma.contenidos,
    cronograma.contenidos_cronograma,
    cronograma.cronogramas,
    cronograma.cronogramas_usuario,
    cronograma.entregas_evento_contenido,
    cronograma.eventos_contenido,
    cronograma.limpieza_objetos_recurso,
    cronograma.pausas_administrativas,
    cronograma.recursos_contenido,
    cronograma.recursos_modulos_destino,
    cronograma.unidades_temporales,
    -- demo
    demo.feedback_demo,
    -- diario
    diario.auditoria_entradas,
    diario.entradas,
    diario.entradas_contenido,
    diario.eventos_entrada,
    diario.metricas_actividad_semanal,
    diario.metricas_actividad_usuario,
    diario.solicitudes_supresion,
    diario.sugerencias_registro,
    -- seguimiento
    seguimiento.accesos_denegados,
    seguimiento.adherencia_global,
    seguimiento.adherencia_sesiones,
    seguimiento.asociaciones_emocion_craving,
    seguimiento.bitacora_recalculo,
    seguimiento.cierres_unidad,
    seguimiento.cola_recalculo,
    seguimiento.craving_unidad,
    seguimiento.distribuciones_emocionales,
    seguimiento.ejecuciones_programadas,
    seguimiento.ejecuciones_usuario,
    seguimiento.entradas_diario,
    seguimiento.episodios_craving,
    seguimiento.estado_indicadores,
    seguimiento.frecuencias_diarias,
    seguimiento.frecuencias_unidad,
    seguimiento.hitos_logro,
    seguimiento.inactividad,
    seguimiento.niveles_progreso,
    seguimiento.patrones_craving,
    seguimiento.puntajes_progreso,
    seguimiento.rachas,
    seguimiento.retroalimentaciones,
    seguimiento.senales_racha,
    seguimiento.sesiones_chat,
    seguimiento.tendencias_consumo,
    seguimiento.uso_diario,
    seguimiento.variables_sesion,
    seguimiento.vista_cohorte,
    -- usuario (sesiones de inicio de sesión y recuperación de contraseña)
    usuario.sesiones,
    usuario.solicitudes_recuperacion
  RESTART IDENTITY;

  FOR i IN 1 .. array_length(bloqueos, 1) LOOP
    EXECUTE format('ALTER TABLE %s ENABLE TRIGGER %I', bloqueos[i][1], bloqueos[i][2]);
  END LOOP;
END
$$;

-- Se conservan (catálogos y configuración):
--   chat: estado_conectividad, recursos_apoyo, taxonomia_variables,
--         taxonomia_versiones, tipo_entrada, tipo_nodo, tipo_respuesta,
--         tipo_terapia
--   cronograma: modulos_sistema
--   diario: versiones_catalogo, catalogo_estado_emocional, banco_palabras,
--           mapeo_evento_categoria, parametros
--   seguimiento: catalogo_indicadores, catalogo_logros, dependencias_recalculo,
--                reglas_calculo, plantillas_retroalimentacion, parametros,
--                parametros_historial
--   usuario: usuarios, consentimientos, linea_base, linea_base_historial