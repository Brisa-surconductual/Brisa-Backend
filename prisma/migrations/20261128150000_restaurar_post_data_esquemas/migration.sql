-- =============================================================================
-- BRISA · Restaurar la sección post-data de usuario/chat/cronograma/administrativo
-- Motivo: la BD se restauró sin la sección post-data de pg_dump y las migraciones
-- 0000_baseline..20261122150100 se marcaron con "migrate resolve --applied" sin ejecutarse.
-- Faltaban todas las PK, UNIQUE, FK, índices y 41 triggers; las tablas, funciones, tipos
-- y CHECK sí existen. Sin estas llaves, ninguna FK nueva (p. ej. módulo diario) se puede crear.
--
-- IDEMPOTENTE: en una BD construida desde cero (shadow DB de migrate dev) todo ya existe
-- y esta migración no hace nada.
-- Generada a partir de schema.prisma (chat, cronograma, usuario) y de
-- 20261120154314_modulo_cronograma (administrativo). Triggers: estado final de las migraciones.
-- =============================================================================

-- ----------------------------------------------------------------------------- 0. DATOS PREVIOS
-- 0.1 Las secuencias de identidad quedaron en 1 tras la restauración: se llevan al máximo id existente.
DO $$
DECLARE r record; v_max bigint;
BEGIN
  FOR r IN
    SELECT c.table_schema, c.table_name, c.column_name,
           pg_get_serial_sequence(format('%I.%I', c.table_schema, c.table_name), c.column_name) AS seq
      FROM information_schema.columns c
     WHERE c.table_schema IN ('usuario', 'chat', 'cronograma', 'administrativo')
       AND pg_get_serial_sequence(format('%I.%I', c.table_schema, c.table_name), c.column_name) IS NOT NULL
  LOOP
    EXECUTE format('SELECT max(%I) FROM %I.%I', r.column_name, r.table_schema, r.table_name) INTO v_max;
    IF v_max IS NOT NULL THEN
      PERFORM setval(r.seq, GREATEST(v_max, (SELECT last_value FROM pg_sequences
                                               WHERE format('%I.%I', schemaname, sequencename) = r.seq)));
    END IF;
  END LOOP;
END $$;

-- 0.2 chat.registro_errores: filas nuevas que reutilizaron ids 1 y 2 por la secuencia reiniciada.
-- No se borran: la más reciente de cada id duplicado recibe un id nuevo de la secuencia.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM chat.registro_errores GROUP BY id_registro_error HAVING count(*) > 1) THEN
    UPDATE chat.registro_errores SET id_registro_error = DEFAULT
     WHERE ctid IN (SELECT ctid FROM (
             SELECT ctid, row_number() OVER (PARTITION BY id_registro_error ORDER BY fecha_error, ctid) AS rn
               FROM chat.registro_errores) d
            WHERE d.rn > 1);
  END IF;
END $$;

-- ----------------------------------------------------------------------------- 1. PRIMARY KEY (55)
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."auditoria_arboles"'::regclass AND contype = 'p') THEN
    ALTER TABLE "chat"."auditoria_arboles" ADD CONSTRAINT "auditoria_arboles_pkey" PRIMARY KEY ("id_auditoria");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."estado_conectividad"'::regclass AND contype = 'p') THEN
    ALTER TABLE "chat"."estado_conectividad" ADD CONSTRAINT "estado_conectividad_pkey" PRIMARY KEY ("id_estado_conectividad");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."estado_sesiones"'::regclass AND contype = 'p') THEN
    ALTER TABLE "chat"."estado_sesiones" ADD CONSTRAINT "estado_sesiones_pkey" PRIMARY KEY ("id_sesion");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."eventos_seguimiento"'::regclass AND contype = 'p') THEN
    ALTER TABLE "chat"."eventos_seguimiento" ADD CONSTRAINT "eventos_seguimiento_pkey" PRIMARY KEY ("id_evento");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."eventos_sincronizacion"'::regclass AND contype = 'p') THEN
    ALTER TABLE "chat"."eventos_sincronizacion" ADD CONSTRAINT "eventos_sincronizacion_pkey" PRIMARY KEY ("id_evento");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."exportaciones"'::regclass AND contype = 'p') THEN
    ALTER TABLE "chat"."exportaciones" ADD CONSTRAINT "exportaciones_pkey" PRIMARY KEY ("id_exportacion");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."flujo_conversacion"'::regclass AND contype = 'p') THEN
    ALTER TABLE "chat"."flujo_conversacion" ADD CONSTRAINT "flujo_conversacion_pkey" PRIMARY KEY ("id_flujo");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."historial_nodos"'::regclass AND contype = 'p') THEN
    ALTER TABLE "chat"."historial_nodos" ADD CONSTRAINT "historial_nodos_pkey" PRIMARY KEY ("id_historial");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."interacciones"'::regclass AND contype = 'p') THEN
    ALTER TABLE "chat"."interacciones" ADD CONSTRAINT "interacciones_pkey" PRIMARY KEY ("id_interaccion");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."intervenciones_sos"'::regclass AND contype = 'p') THEN
    ALTER TABLE "chat"."intervenciones_sos" ADD CONSTRAINT "intervenciones_sos_pkey" PRIMARY KEY ("id_intervencion");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."nodos"'::regclass AND contype = 'p') THEN
    ALTER TABLE "chat"."nodos" ADD CONSTRAINT "nodos_pkey" PRIMARY KEY ("id_nodo");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."perfil_clinico"'::regclass AND contype = 'p') THEN
    ALTER TABLE "chat"."perfil_clinico" ADD CONSTRAINT "perfil_clinico_pkey" PRIMARY KEY ("id_usuario");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."punto_control"'::regclass AND contype = 'p') THEN
    ALTER TABLE "chat"."punto_control" ADD CONSTRAINT "punto_control_pkey" PRIMARY KEY ("id_punto_control");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."recursos_apoyo"'::regclass AND contype = 'p') THEN
    ALTER TABLE "chat"."recursos_apoyo" ADD CONSTRAINT "recursos_apoyo_pkey" PRIMARY KEY ("id_recurso_apoyo");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."registro_errores"'::regclass AND contype = 'p') THEN
    ALTER TABLE "chat"."registro_errores" ADD CONSTRAINT "registro_errores_pkey" PRIMARY KEY ("id_registro_error");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."reglas_nodos"'::regclass AND contype = 'p') THEN
    ALTER TABLE "chat"."reglas_nodos" ADD CONSTRAINT "reglas_nodos_pkey" PRIMARY KEY ("id_regla");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."reglas_validaciones"'::regclass AND contype = 'p') THEN
    ALTER TABLE "chat"."reglas_validaciones" ADD CONSTRAINT "reglas_validaciones_pkey" PRIMARY KEY ("id_regla_validacion");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."respuestas"'::regclass AND contype = 'p') THEN
    ALTER TABLE "chat"."respuestas" ADD CONSTRAINT "respuestas_pkey" PRIMARY KEY ("id_respuesta");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."sesiones"'::regclass AND contype = 'p') THEN
    ALTER TABLE "chat"."sesiones" ADD CONSTRAINT "sesiones_pkey" PRIMARY KEY ("id_sesion");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."sincronizaciones"'::regclass AND contype = 'p') THEN
    ALTER TABLE "chat"."sincronizaciones" ADD CONSTRAINT "sincronizaciones_pkey" PRIMARY KEY ("id_sincronizacion");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."taxonomia_variables"'::regclass AND contype = 'p') THEN
    ALTER TABLE "chat"."taxonomia_variables" ADD CONSTRAINT "taxonomia_variables_pkey" PRIMARY KEY ("id_variable");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."taxonomia_versiones"'::regclass AND contype = 'p') THEN
    ALTER TABLE "chat"."taxonomia_versiones" ADD CONSTRAINT "taxonomia_versiones_pkey" PRIMARY KEY ("id_version");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."tipo_entrada"'::regclass AND contype = 'p') THEN
    ALTER TABLE "chat"."tipo_entrada" ADD CONSTRAINT "tipo_entrada_pkey" PRIMARY KEY ("id_tipo_entrada");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."tipo_nodo"'::regclass AND contype = 'p') THEN
    ALTER TABLE "chat"."tipo_nodo" ADD CONSTRAINT "tipo_nodo_pkey" PRIMARY KEY ("id_tipo_nodo");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."tipo_respuesta"'::regclass AND contype = 'p') THEN
    ALTER TABLE "chat"."tipo_respuesta" ADD CONSTRAINT "tipo_respuesta_pkey" PRIMARY KEY ("id_tipo_respuesta");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."tipo_terapia"'::regclass AND contype = 'p') THEN
    ALTER TABLE "chat"."tipo_terapia" ADD CONSTRAINT "tipo_terapia_pkey" PRIMARY KEY ("id_tipo_terapia");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."variables_etiquetadas"'::regclass AND contype = 'p') THEN
    ALTER TABLE "chat"."variables_etiquetadas" ADD CONSTRAINT "variables_etiquetadas_pkey" PRIMARY KEY ("id_variable_etiquetada");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"cronograma"."contenidos"'::regclass AND contype = 'p') THEN
    ALTER TABLE "cronograma"."contenidos" ADD CONSTRAINT "contenidos_pkey" PRIMARY KEY ("id_contenido");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"cronograma"."contenidos_cronograma"'::regclass AND contype = 'p') THEN
    ALTER TABLE "cronograma"."contenidos_cronograma" ADD CONSTRAINT "contenidos_cronograma_pkey" PRIMARY KEY ("id_contenido_cronograma");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"cronograma"."cronogramas"'::regclass AND contype = 'p') THEN
    ALTER TABLE "cronograma"."cronogramas" ADD CONSTRAINT "cronogramas_pkey" PRIMARY KEY ("id_cronograma");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"cronograma"."cronogramas_usuario"'::regclass AND contype = 'p') THEN
    ALTER TABLE "cronograma"."cronogramas_usuario" ADD CONSTRAINT "cronogramas_usuario_pkey" PRIMARY KEY ("id_cronograma_usuario");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"cronograma"."entregas_evento_contenido"'::regclass AND contype = 'p') THEN
    ALTER TABLE "cronograma"."entregas_evento_contenido" ADD CONSTRAINT "entregas_evento_contenido_pkey" PRIMARY KEY ("id_evento", "id_modulo");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"cronograma"."eventos_contenido"'::regclass AND contype = 'p') THEN
    ALTER TABLE "cronograma"."eventos_contenido" ADD CONSTRAINT "eventos_contenido_pkey" PRIMARY KEY ("id_evento");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"cronograma"."limpieza_objetos_recurso"'::regclass AND contype = 'p') THEN
    ALTER TABLE "cronograma"."limpieza_objetos_recurso" ADD CONSTRAINT "limpieza_objetos_recurso_pkey" PRIMARY KEY ("id_limpieza");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"cronograma"."modulos_sistema"'::regclass AND contype = 'p') THEN
    ALTER TABLE "cronograma"."modulos_sistema" ADD CONSTRAINT "modulos_sistema_pkey" PRIMARY KEY ("id_modulo");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"cronograma"."pausas_administrativas"'::regclass AND contype = 'p') THEN
    ALTER TABLE "cronograma"."pausas_administrativas" ADD CONSTRAINT "pausas_administrativas_pkey" PRIMARY KEY ("id_pausa");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"cronograma"."recursos_contenido"'::regclass AND contype = 'p') THEN
    ALTER TABLE "cronograma"."recursos_contenido" ADD CONSTRAINT "recursos_contenido_pkey" PRIMARY KEY ("id_recurso");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"cronograma"."recursos_modulos_destino"'::regclass AND contype = 'p') THEN
    ALTER TABLE "cronograma"."recursos_modulos_destino" ADD CONSTRAINT "recursos_modulos_destino_pkey" PRIMARY KEY ("id_recurso", "id_modulo");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"cronograma"."unidades_temporales"'::regclass AND contype = 'p') THEN
    ALTER TABLE "cronograma"."unidades_temporales" ADD CONSTRAINT "unidades_temporales_pkey" PRIMARY KEY ("id_unidad_temporal");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"usuario"."consentimientos"'::regclass AND contype = 'p') THEN
    ALTER TABLE "usuario"."consentimientos" ADD CONSTRAINT "consentimientos_pkey" PRIMARY KEY ("id_consentimiento");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"usuario"."linea_base"'::regclass AND contype = 'p') THEN
    ALTER TABLE "usuario"."linea_base" ADD CONSTRAINT "linea_base_pkey" PRIMARY KEY ("id_linea_base");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"usuario"."linea_base_historial"'::regclass AND contype = 'p') THEN
    ALTER TABLE "usuario"."linea_base_historial" ADD CONSTRAINT "linea_base_historial_pkey" PRIMARY KEY ("id_historial");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"usuario"."sesiones"'::regclass AND contype = 'p') THEN
    ALTER TABLE "usuario"."sesiones" ADD CONSTRAINT "sesiones_pkey" PRIMARY KEY ("id_sesion");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"usuario"."solicitudes_recuperacion"'::regclass AND contype = 'p') THEN
    ALTER TABLE "usuario"."solicitudes_recuperacion" ADD CONSTRAINT "solicitudes_recuperacion_pkey" PRIMARY KEY ("id_solicitud");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"usuario"."usuarios"'::regclass AND contype = 'p') THEN
    ALTER TABLE "usuario"."usuarios" ADD CONSTRAINT "usuarios_pkey" PRIMARY KEY ("id_usuario");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"administrativo"."cohortes"'::regclass AND contype = 'p') THEN
    ALTER TABLE "administrativo"."cohortes" ADD CONSTRAINT "cohortes_pkey" PRIMARY KEY ("id_cohorte");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"administrativo"."cohorte_participantes"'::regclass AND contype = 'p') THEN
    ALTER TABLE "administrativo"."cohorte_participantes" ADD CONSTRAINT "cohorte_participantes_pkey" PRIMARY KEY ("id_cohorte_participante");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"administrativo"."cohorte_participantes_historial"'::regclass AND contype = 'p') THEN
    ALTER TABLE "administrativo"."cohorte_participantes_historial" ADD CONSTRAINT "cohorte_participantes_historial_pkey" PRIMARY KEY ("id_historial");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"administrativo"."seudonimos_participante"'::regclass AND contype = 'p') THEN
    ALTER TABLE "administrativo"."seudonimos_participante" ADD CONSTRAINT "seudonimos_participante_pkey" PRIMARY KEY ("id_usuario");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"administrativo"."autorizaciones_transicion_modalidad"'::regclass AND contype = 'p') THEN
    ALTER TABLE "administrativo"."autorizaciones_transicion_modalidad" ADD CONSTRAINT "autorizaciones_transicion_modalidad_pkey" PRIMARY KEY ("id_autorizacion");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"administrativo"."permisos_acceso_individual"'::regclass AND contype = 'p') THEN
    ALTER TABLE "administrativo"."permisos_acceso_individual" ADD CONSTRAINT "permisos_acceso_individual_pkey" PRIMARY KEY ("id_permiso");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"administrativo"."alertas_gestion_admin"'::regclass AND contype = 'p') THEN
    ALTER TABLE "administrativo"."alertas_gestion_admin" ADD CONSTRAINT "alertas_gestion_admin_pkey" PRIMARY KEY ("id_alerta_gestion");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"administrativo"."bitacora_auditoria"'::regclass AND contype = 'p') THEN
    ALTER TABLE "administrativo"."bitacora_auditoria" ADD CONSTRAINT "bitacora_auditoria_pkey" PRIMARY KEY ("id_auditoria");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"administrativo"."reportes_periodicos"'::regclass AND contype = 'p') THEN
    ALTER TABLE "administrativo"."reportes_periodicos" ADD CONSTRAINT "reportes_periodicos_pkey" PRIMARY KEY ("id_reporte");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"administrativo"."snapshots_vista"'::regclass AND contype = 'p') THEN
    ALTER TABLE "administrativo"."snapshots_vista" ADD CONSTRAINT "snapshots_vista_pkey" PRIMARY KEY ("id_snapshot");
  END IF;
END $$;

-- ----------------------------------------------------------------------------- 2. UNIQUE (12 constraints + 36 índices)
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."flujo_conversacion"'::regclass AND conname = 'uq_flujo_id_version') THEN
    ALTER TABLE "chat"."flujo_conversacion" ADD CONSTRAINT "uq_flujo_id_version" UNIQUE (id_flujo, version);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."historial_nodos"'::regclass AND conname = 'uq_historial_interaccion') THEN
    ALTER TABLE "chat"."historial_nodos" ADD CONSTRAINT "uq_historial_interaccion" UNIQUE (id_interaccion);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."interacciones"'::regclass AND conname = 'uq_interacciones_sesion_secuencia') THEN
    ALTER TABLE "chat"."interacciones" ADD CONSTRAINT "uq_interacciones_sesion_secuencia" UNIQUE (id_sesion, secuencia);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."nodos"'::regclass AND conname = 'uq_nodos_id_flujo') THEN
    ALTER TABLE "chat"."nodos" ADD CONSTRAINT "uq_nodos_id_flujo" UNIQUE (id_nodo, id_flujo);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."reglas_nodos"'::regclass AND conname = 'uq_reglas_nodos_origen_orden') THEN
    ALTER TABLE "chat"."reglas_nodos" ADD CONSTRAINT "uq_reglas_nodos_origen_orden" UNIQUE (id_nodo_origen, orden_evaluacion) DEFERRABLE INITIALLY DEFERRED;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."reglas_nodos"'::regclass AND conname = 'uq_reglas_nodos_regla_validacion') THEN
    ALTER TABLE "chat"."reglas_nodos" ADD CONSTRAINT "uq_reglas_nodos_regla_validacion" UNIQUE (id_regla_validacion);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."eventos_seguimiento"'::regclass AND conname = 'uq_eventos_seguimiento_sesion_origen') THEN
    ALTER TABLE "chat"."eventos_seguimiento" ADD CONSTRAINT "uq_eventos_seguimiento_sesion_origen" UNIQUE (id_sesion, origen_evento);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."taxonomia_versiones"'::regclass AND conname = 'uq_taxonomia_version') THEN
    ALTER TABLE "chat"."taxonomia_versiones" ADD CONSTRAINT "uq_taxonomia_version" UNIQUE (version);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."taxonomia_variables"'::regclass AND conname = 'uq_taxonomia_variable_codigo') THEN
    ALTER TABLE "chat"."taxonomia_variables" ADD CONSTRAINT "uq_taxonomia_variable_codigo" UNIQUE (codigo);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."variables_etiquetadas"'::regclass AND conname = 'uq_variable_etiquetada_interaccion') THEN
    ALTER TABLE "chat"."variables_etiquetadas" ADD CONSTRAINT "uq_variable_etiquetada_interaccion" UNIQUE (id_interaccion);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."recursos_apoyo"'::regclass AND conname = 'uq_recursos_apoyo_nombre') THEN
    ALTER TABLE "chat"."recursos_apoyo" ADD CONSTRAINT "uq_recursos_apoyo_nombre" UNIQUE (nombre);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."intervenciones_sos"'::regclass AND conname = 'uq_intervenciones_sos_sesion') THEN
    ALTER TABLE "chat"."intervenciones_sos" ADD CONSTRAINT "uq_intervenciones_sos_sesion" UNIQUE (id_sesion_sos);
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "estado_conectividad_nombre_key" ON "chat"."estado_conectividad"("nombre");
CREATE UNIQUE INDEX IF NOT EXISTS "uq_flujo_publicado_grupal" ON "chat"."flujo_conversacion"("modalidad") WHERE ((estado = 'PUBLICADO'::chat.estado_flujo_enum) AND (modalidad = 'GRUPAL'::chat.modalidad_enum));
CREATE UNIQUE INDEX IF NOT EXISTS "uq_flujo_version_sos" ON "chat"."flujo_conversacion"("version") WHERE (modalidad = 'SOS'::chat.modalidad_enum);
CREATE UNIQUE INDEX IF NOT EXISTS "uq_flujo_publicado_personalizada" ON "chat"."flujo_conversacion"("modalidad", "tipo_dependencia", "tipo_craving") WHERE ((estado = 'PUBLICADO'::chat.estado_flujo_enum) AND (modalidad = 'PERSONALIZADA'::chat.modalidad_enum));
CREATE UNIQUE INDEX IF NOT EXISTS "uq_flujo_version_personalizada" ON "chat"."flujo_conversacion"("tipo_dependencia", "tipo_craving", "version") WHERE (modalidad = 'PERSONALIZADA'::chat.modalidad_enum);
CREATE UNIQUE INDEX IF NOT EXISTS "uq_intervenciones_sos_en_curso" ON "chat"."intervenciones_sos"("id_usuario") WHERE (estado = 'EN_CURSO'::chat.estado_intervencion_sos_enum);
CREATE UNIQUE INDEX IF NOT EXISTS "uq_nodo_final_por_flujo" ON "chat"."nodos"("id_flujo") WHERE (es_nodo_final = true);
CREATE UNIQUE INDEX IF NOT EXISTS "tipo_entrada_nombre_key" ON "chat"."tipo_entrada"("nombre");
CREATE UNIQUE INDEX IF NOT EXISTS "tipo_nodo_nombre_key" ON "chat"."tipo_nodo"("nombre");
CREATE UNIQUE INDEX IF NOT EXISTS "tipo_respuesta_codigo_key" ON "chat"."tipo_respuesta"("codigo");
CREATE UNIQUE INDEX IF NOT EXISTS "uq_tipoterapia_vigente_por_usuario" ON "chat"."tipo_terapia"("id_usuario") WHERE (fecha_vigencia_hasta IS NULL);
CREATE UNIQUE INDEX IF NOT EXISTS "uq_contenido_orden_en_unidad_temporal" ON "cronograma"."contenidos_cronograma"("id_unidad_temporal", "orden_contenido") WHERE (orden_contenido IS NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS "uq_contenido_unico_por_cronograma" ON "cronograma"."contenidos_cronograma"("id_cronograma", "id_contenido");
CREATE UNIQUE INDEX IF NOT EXISTS "uq_cronogramas_base_activo" ON "cronograma"."cronogramas"("es_base") WHERE ((es_base = true) AND (estado = 'ACTIVO'::cronograma.estado_cronograma_enum));
CREATE UNIQUE INDEX IF NOT EXISTS "uq_cronograma_usuario_unico" ON "cronograma"."cronogramas_usuario"("id_usuario");
CREATE UNIQUE INDEX IF NOT EXISTS "uq_evento_contenido_transicion" ON "cronograma"."eventos_contenido"("id_contenido_cronograma", "estado_nuevo");
CREATE UNIQUE INDEX IF NOT EXISTS "limpieza_objetos_recurso_clave_almacenamiento_key" ON "cronograma"."limpieza_objetos_recurso"("clave_almacenamiento");
CREATE UNIQUE INDEX IF NOT EXISTS "uq_modulo_codigo" ON "cronograma"."modulos_sistema"("codigo_modulo");
CREATE UNIQUE INDEX IF NOT EXISTS "uq_recurso_clave_almacenamiento" ON "cronograma"."recursos_contenido"("clave_almacenamiento") WHERE (clave_almacenamiento IS NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS "uq_recurso_orden" ON "cronograma"."recursos_contenido"("id_contenido", "orden_bloque");
CREATE UNIQUE INDEX IF NOT EXISTS "uq_unidad_temporal_orden" ON "cronograma"."unidades_temporales"("id_cronograma", "orden_unidad");
CREATE UNIQUE INDEX IF NOT EXISTS "uq_linea_base_usuario" ON "usuario"."linea_base"("id_usuario");
CREATE UNIQUE INDEX IF NOT EXISTS "uq_sesiones_token_hash" ON "usuario"."sesiones"("token_hash");
CREATE UNIQUE INDEX IF NOT EXISTS "uq_codigo-hash" ON "usuario"."solicitudes_recuperacion"("codigo_hash");
CREATE UNIQUE INDEX IF NOT EXISTS "uq_usuarios_correo" ON "usuario"."usuarios"("correo_electronico");
CREATE UNIQUE INDEX IF NOT EXISTS "uq_cohorte_nombre_vigente" ON "administrativo"."cohortes"("nombre_cohorte") WHERE (fecha_eliminacion IS NULL);
CREATE UNIQUE INDEX IF NOT EXISTS "uq_membresia_cohorte_usuario" ON "administrativo"."cohorte_participantes"("id_cohorte", "id_usuario");
CREATE UNIQUE INDEX IF NOT EXISTS "uq_seudonimo_codigo" ON "administrativo"."seudonimos_participante"("codigo_participante");
CREATE UNIQUE INDEX IF NOT EXISTS "uq_autorizacion_vigente_cohorte" ON "administrativo"."autorizaciones_transicion_modalidad"("id_cohorte") WHERE ((estado_transicion = 'AUTORIZADA'::administrativo.estado_transicion_enum) AND (fecha_consumo IS NULL));
CREATE UNIQUE INDEX IF NOT EXISTS "uq_permiso_individual_no_revocado" ON "administrativo"."permisos_acceso_individual"("id_usuario_administrativo", "id_participante", "alcance") WHERE (revocado_en IS NULL);
CREATE UNIQUE INDEX IF NOT EXISTS "uq_alerta_externo" ON "administrativo"."alertas_gestion_admin"("id_alerta_externo");
CREATE UNIQUE INDEX IF NOT EXISTS "uq_reporte_cohorte_unidad" ON "administrativo"."reportes_periodicos"("id_cohorte", "id_unidad_temporal");
CREATE UNIQUE INDEX IF NOT EXISTS "uq_reporte_clave" ON "administrativo"."reportes_periodicos"("clave_almacenamiento") WHERE (clave_almacenamiento IS NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS "uq_snapshot_cohorte_vista" ON "administrativo"."snapshots_vista"("id_cohorte", "vista");
CREATE UNIQUE INDEX IF NOT EXISTS "uq_nodo_inicial_por_flujo" ON "chat"."nodos"("id_flujo") WHERE (es_nodo_inicial = true);
CREATE UNIQUE INDEX IF NOT EXISTS "uq_flujo_publicado_sos" ON "chat"."flujo_conversacion"("modalidad") WHERE ((estado = 'PUBLICADO'::chat.estado_flujo_enum) AND (modalidad = 'SOS'::chat.modalidad_enum));

-- ----------------------------------------------------------------------------- 3. ÍNDICES (52)
CREATE INDEX IF NOT EXISTS "ix_auditoria_arbol_flujo_fecha" ON "chat"."auditoria_arboles"("id_flujo", "fecha_operacion");
CREATE INDEX IF NOT EXISTS "ix_eventos_seguimiento_pendientes" ON "chat"."eventos_seguimiento"("proximo_envio_en", "id_evento") WHERE (estado <> 'ENTREGADO'::chat.estado_evento_seguimiento_enum);
CREATE INDEX IF NOT EXISTS "idx_eventos_sync_sesion" ON "chat"."eventos_sincronizacion"("id_sesion");
CREATE INDEX IF NOT EXISTS "idx_eventos_sync_usuario_fecha" ON "chat"."eventos_sincronizacion"("id_usuario", "fecha_inicio" DESC);
CREATE INDEX IF NOT EXISTS "ix_historial_sesion" ON "chat"."historial_nodos"("id_sesion", "timestamp_interaccion");
CREATE INDEX IF NOT EXISTS "ix_interacciones_sesion_tiempo" ON "chat"."interacciones"("id_sesion", "timestamp_interaccion");
CREATE INDEX IF NOT EXISTS "ix_intervenciones_sos_contexto" ON "chat"."intervenciones_sos"("fecha_cierre") WHERE (contexto_origen IS NOT NULL);
CREATE INDEX IF NOT EXISTS "ix_intervenciones_sos_usuario" ON "chat"."intervenciones_sos"("id_usuario", "fecha_activacion" DESC);
CREATE INDEX IF NOT EXISTS "ix_intervenciones_sos_vencimiento" ON "chat"."intervenciones_sos"("fecha_limite") WHERE (estado = 'EN_CURSO'::chat.estado_intervencion_sos_enum);
CREATE INDEX IF NOT EXISTS "idx_nodos_contenido_cronograma" ON "chat"."nodos"("id_contenido_cronograma");
CREATE INDEX IF NOT EXISTS "idx_nodos_contenido" ON "chat"."nodos"("id_contenido");
CREATE INDEX IF NOT EXISTS "ix_recursos_apoyo_activos" ON "chat"."recursos_apoyo"("orden", "nombre") WHERE (activo);
CREATE INDEX IF NOT EXISTS "ix_registro_errores_request_id" ON "chat"."registro_errores"("x_request_id");
CREATE INDEX IF NOT EXISTS "ix_registro_errores_ventana_cliente" ON "chat"."registro_errores"("id_usuario", "fecha_error") WHERE ((origen)::text = 'CLIENTE'::text);
CREATE INDEX IF NOT EXISTS "idx_reglas_nodos_destino" ON "chat"."reglas_nodos"("id_nodo_destino", "id_flujo");
CREATE INDEX IF NOT EXISTS "ix_sesiones_usuario" ON "chat"."sesiones"("id_usuario");
CREATE INDEX IF NOT EXISTS "idx_sesiones_nodo_actual" ON "chat"."sesiones"("id_nodo_actual", "id_flujo_conversacional");
CREATE INDEX IF NOT EXISTS "ix_variables_etiquetadas_sesion" ON "chat"."variables_etiquetadas"("id_sesion", "secuencia");
CREATE INDEX IF NOT EXISTS "ix_variables_etiquetadas_usuario_codigo" ON "chat"."variables_etiquetadas"("id_usuario", "codigo_variable", "timestamp_interaccion");
CREATE INDEX IF NOT EXISTS "ix_contenidos_cronograma_disponibilidad" ON "cronograma"."contenidos_cronograma"("fecha_inicio_disponibilidad", "fecha_fin_disponibilidad");
CREATE INDEX IF NOT EXISTS "ix_contenidos_cronograma_unidad" ON "cronograma"."contenidos_cronograma"("id_unidad_temporal");
CREATE INDEX IF NOT EXISTS "ix_cronogramas_usuario_cronograma" ON "cronograma"."cronogramas_usuario"("id_cronograma");
CREATE INDEX IF NOT EXISTS "ix_entregas_evento_pendientes" ON "cronograma"."entregas_evento_contenido"("fecha_creacion") WHERE (fecha_publicacion IS NULL);
CREATE INDEX IF NOT EXISTS "ix_eventos_contenido_cronograma" ON "cronograma"."eventos_contenido"("id_cronograma", "fecha_cambio");
CREATE INDEX IF NOT EXISTS "ix_limpieza_objetos_pendientes" ON "cronograma"."limpieza_objetos_recurso"("disponible_desde", "id_limpieza") WHERE ((estado)::text <> 'COMPLETADO'::text);
CREATE INDEX IF NOT EXISTS "ix_pausas_cronograma_usuario" ON "cronograma"."pausas_administrativas"("id_cronograma_usuario");
CREATE INDEX IF NOT EXISTS "ix_pausas_usuario" ON "cronograma"."pausas_administrativas"("id_usuario");
CREATE INDEX IF NOT EXISTS "ix_recursos_modulos_destino_modulo" ON "cronograma"."recursos_modulos_destino"("id_modulo");
CREATE INDEX IF NOT EXISTS "ix_unidades_temporales_cronograma" ON "cronograma"."unidades_temporales"("id_cronograma");
CREATE INDEX IF NOT EXISTS "ix_historial_usuario_fecha" ON "usuario"."linea_base_historial"("id_usuario", "fecha_modificacion" DESC);
CREATE INDEX IF NOT EXISTS "ix_sesiones_activa_ultima_interaccion" ON "usuario"."sesiones"("fecha_ultima_interaccion") WHERE (activa = true);
CREATE INDEX IF NOT EXISTS "ix_sesiones_usuario_activa" ON "usuario"."sesiones"("id_usuario") WHERE (activa = true);
CREATE INDEX IF NOT EXISTS "ix_recuperacion_estado" ON "usuario"."solicitudes_recuperacion"("estado_codigo");
CREATE INDEX IF NOT EXISTS "ix_recuperacion_rate_limit" ON "usuario"."solicitudes_recuperacion"("correo_electronico", "direccion_ip", "fecha_solicitud");
CREATE INDEX IF NOT EXISTS "ix_usuarios_estado_registro" ON "usuario"."usuarios"("estado_registro");
CREATE INDEX IF NOT EXISTS "ix_usuarios_rol" ON "usuario"."usuarios"("rol");
CREATE INDEX IF NOT EXISTS "ix_cohortes_estado" ON "administrativo"."cohortes"("estado") WHERE (fecha_eliminacion IS NULL);
CREATE INDEX IF NOT EXISTS "ix_cohortes_cronograma" ON "administrativo"."cohortes"("id_cronograma");
CREATE INDEX IF NOT EXISTS "ix_membresia_cohorte_estado" ON "administrativo"."cohorte_participantes"("id_cohorte", "estado");
CREATE INDEX IF NOT EXISTS "ix_membresia_usuario" ON "administrativo"."cohorte_participantes"("id_usuario");
CREATE INDEX IF NOT EXISTS "ix_historial_membresia" ON "administrativo"."cohorte_participantes_historial"("id_cohorte_participante", "fecha_cambio" DESC);
CREATE INDEX IF NOT EXISTS "ix_autorizacion_cohorte" ON "administrativo"."autorizaciones_transicion_modalidad"("id_cohorte", "fecha_solicitud" DESC);
CREATE INDEX IF NOT EXISTS "ix_permiso_participante" ON "administrativo"."permisos_acceso_individual"("id_participante");
CREATE INDEX IF NOT EXISTS "ix_alerta_gestion_participante" ON "administrativo"."alertas_gestion_admin"("id_participante", "fecha_atencion" DESC);
CREATE INDEX IF NOT EXISTS "ix_alerta_gestion_cohorte" ON "administrativo"."alertas_gestion_admin"("id_cohorte", "fecha_atencion" DESC);
CREATE INDEX IF NOT EXISTS "ix_bitacora_fecha" ON "administrativo"."bitacora_auditoria"("marca_temporal" DESC);
CREATE INDEX IF NOT EXISTS "ix_bitacora_admin_fecha" ON "administrativo"."bitacora_auditoria"("id_usuario_administrativo", "marca_temporal" DESC);
CREATE INDEX IF NOT EXISTS "ix_bitacora_accion_fecha" ON "administrativo"."bitacora_auditoria"("accion", "marca_temporal" DESC);
CREATE INDEX IF NOT EXISTS "ix_bitacora_participante" ON "administrativo"."bitacora_auditoria"("id_participante", "marca_temporal" DESC) WHERE (id_participante IS NOT NULL);
CREATE INDEX IF NOT EXISTS "ix_bitacora_no_exitosas" ON "administrativo"."bitacora_auditoria"("marca_temporal") WHERE (estado_accion <> 'EXITOSA'::administrativo.estado_accion_enum);
CREATE INDEX IF NOT EXISTS "ix_bitacora_tx_recurso" ON "administrativo"."bitacora_auditoria"("id_transaccion", "id_recurso");
CREATE INDEX IF NOT EXISTS "ix_reportes_pendientes" ON "administrativo"."reportes_periodicos"("estado") WHERE (estado <> 'GENERADO'::administrativo.estado_reporte_enum);

-- ----------------------------------------------------------------------------- 4. FOREIGN KEY (100)
-- Cada FK se crea NOT VALID (rige para filas nuevas) y luego se intenta validar.
-- Si hay filas huérfanas previas queda NOT VALID; se valida después de limpiar los datos con:
--   ALTER TABLE <tabla> VALIDATE CONSTRAINT <fk>;
-- Pendientes:  SELECT conrelid::regclass, conname FROM pg_constraint WHERE contype = 'f' AND NOT convalidated;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"usuario"."linea_base"'::regclass AND conname = 'fk_linea_base_usuario') THEN
    ALTER TABLE "usuario"."linea_base" ADD CONSTRAINT "fk_linea_base_usuario" FOREIGN KEY ("id_usuario") REFERENCES "usuario"."usuarios"("id_usuario") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "usuario"."linea_base" VALIDATE CONSTRAINT "fk_linea_base_usuario";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_linea_base_usuario';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"usuario"."linea_base_historial"'::regclass AND conname = 'fk_historial_linea_base') THEN
    ALTER TABLE "usuario"."linea_base_historial" ADD CONSTRAINT "fk_historial_linea_base" FOREIGN KEY ("id_linea_base") REFERENCES "usuario"."linea_base"("id_linea_base") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "usuario"."linea_base_historial" VALIDATE CONSTRAINT "fk_historial_linea_base";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_historial_linea_base';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"usuario"."linea_base_historial"'::regclass AND conname = 'fk_historial_usuario') THEN
    ALTER TABLE "usuario"."linea_base_historial" ADD CONSTRAINT "fk_historial_usuario" FOREIGN KEY ("id_usuario") REFERENCES "usuario"."usuarios"("id_usuario") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "usuario"."linea_base_historial" VALIDATE CONSTRAINT "fk_historial_usuario";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_historial_usuario';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"usuario"."sesiones"'::regclass AND conname = 'fk_sesiones_usuario') THEN
    ALTER TABLE "usuario"."sesiones" ADD CONSTRAINT "fk_sesiones_usuario" FOREIGN KEY ("id_usuario") REFERENCES "usuario"."usuarios"("id_usuario") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "usuario"."sesiones" VALIDATE CONSTRAINT "fk_sesiones_usuario";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_sesiones_usuario';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"usuario"."solicitudes_recuperacion"'::regclass AND conname = 'fk_recuperacion_usuario') THEN
    ALTER TABLE "usuario"."solicitudes_recuperacion" ADD CONSTRAINT "fk_recuperacion_usuario" FOREIGN KEY ("id_usuario") REFERENCES "usuario"."usuarios"("id_usuario") ON DELETE SET NULL ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "usuario"."solicitudes_recuperacion" VALIDATE CONSTRAINT "fk_recuperacion_usuario";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_recuperacion_usuario';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"usuario"."usuarios"'::regclass AND conname = 'fk_usuarios_consentimiento') THEN
    ALTER TABLE "usuario"."usuarios" ADD CONSTRAINT "fk_usuarios_consentimiento" FOREIGN KEY ("id_consentimiento") REFERENCES "usuario"."consentimientos"("id_consentimiento") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "usuario"."usuarios" VALIDATE CONSTRAINT "fk_usuarios_consentimiento";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_usuarios_consentimiento';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"cronograma"."contenidos_cronograma"'::regclass AND conname = 'fk_contenido_cronograma_contenido') THEN
    ALTER TABLE "cronograma"."contenidos_cronograma" ADD CONSTRAINT "fk_contenido_cronograma_contenido" FOREIGN KEY ("id_contenido") REFERENCES "cronograma"."contenidos"("id_contenido") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "cronograma"."contenidos_cronograma" VALIDATE CONSTRAINT "fk_contenido_cronograma_contenido";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_contenido_cronograma_contenido';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"cronograma"."contenidos_cronograma"'::regclass AND conname = 'fk_contenido_cronograma_cronograma') THEN
    ALTER TABLE "cronograma"."contenidos_cronograma" ADD CONSTRAINT "fk_contenido_cronograma_cronograma" FOREIGN KEY ("id_cronograma") REFERENCES "cronograma"."cronogramas"("id_cronograma") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "cronograma"."contenidos_cronograma" VALIDATE CONSTRAINT "fk_contenido_cronograma_cronograma";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_contenido_cronograma_cronograma';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"cronograma"."contenidos_cronograma"'::regclass AND conname = 'fk_contenido_unidad_temporal') THEN
    ALTER TABLE "cronograma"."contenidos_cronograma" ADD CONSTRAINT "fk_contenido_unidad_temporal" FOREIGN KEY ("id_unidad_temporal") REFERENCES "cronograma"."unidades_temporales"("id_unidad_temporal") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "cronograma"."contenidos_cronograma" VALIDATE CONSTRAINT "fk_contenido_unidad_temporal";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_contenido_unidad_temporal';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"cronograma"."cronogramas_usuario"'::regclass AND conname = 'fk_cronograma_usuario_cronograma') THEN
    ALTER TABLE "cronograma"."cronogramas_usuario" ADD CONSTRAINT "fk_cronograma_usuario_cronograma" FOREIGN KEY ("id_cronograma") REFERENCES "cronograma"."cronogramas"("id_cronograma") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "cronograma"."cronogramas_usuario" VALIDATE CONSTRAINT "fk_cronograma_usuario_cronograma";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_cronograma_usuario_cronograma';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"cronograma"."cronogramas_usuario"'::regclass AND conname = 'fk_cronograma_usuario_usuario') THEN
    ALTER TABLE "cronograma"."cronogramas_usuario" ADD CONSTRAINT "fk_cronograma_usuario_usuario" FOREIGN KEY ("id_usuario") REFERENCES "usuario"."usuarios"("id_usuario") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "cronograma"."cronogramas_usuario" VALIDATE CONSTRAINT "fk_cronograma_usuario_usuario";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_cronograma_usuario_usuario';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"cronograma"."eventos_contenido"'::regclass AND conname = 'fk_evento_contenido') THEN
    ALTER TABLE "cronograma"."eventos_contenido" ADD CONSTRAINT "fk_evento_contenido" FOREIGN KEY ("id_contenido_cronograma") REFERENCES "cronograma"."contenidos_cronograma"("id_contenido_cronograma") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "cronograma"."eventos_contenido" VALIDATE CONSTRAINT "fk_evento_contenido";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_evento_contenido';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"cronograma"."eventos_contenido"'::regclass AND conname = 'fk_evento_cronograma') THEN
    ALTER TABLE "cronograma"."eventos_contenido" ADD CONSTRAINT "fk_evento_cronograma" FOREIGN KEY ("id_cronograma") REFERENCES "cronograma"."cronogramas"("id_cronograma") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "cronograma"."eventos_contenido" VALIDATE CONSTRAINT "fk_evento_cronograma";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_evento_cronograma';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"cronograma"."entregas_evento_contenido"'::regclass AND conname = 'fk_entrega_evento') THEN
    ALTER TABLE "cronograma"."entregas_evento_contenido" ADD CONSTRAINT "fk_entrega_evento" FOREIGN KEY ("id_evento") REFERENCES "cronograma"."eventos_contenido"("id_evento") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "cronograma"."entregas_evento_contenido" VALIDATE CONSTRAINT "fk_entrega_evento";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_entrega_evento';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"cronograma"."entregas_evento_contenido"'::regclass AND conname = 'fk_entrega_modulo') THEN
    ALTER TABLE "cronograma"."entregas_evento_contenido" ADD CONSTRAINT "fk_entrega_modulo" FOREIGN KEY ("id_modulo") REFERENCES "cronograma"."modulos_sistema"("id_modulo") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "cronograma"."entregas_evento_contenido" VALIDATE CONSTRAINT "fk_entrega_modulo";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_entrega_modulo';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"cronograma"."pausas_administrativas"'::regclass AND conname = 'fk_pausa_cronograma_usuario') THEN
    ALTER TABLE "cronograma"."pausas_administrativas" ADD CONSTRAINT "fk_pausa_cronograma_usuario" FOREIGN KEY ("id_cronograma_usuario") REFERENCES "cronograma"."cronogramas_usuario"("id_cronograma_usuario") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "cronograma"."pausas_administrativas" VALIDATE CONSTRAINT "fk_pausa_cronograma_usuario";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_pausa_cronograma_usuario';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"cronograma"."pausas_administrativas"'::regclass AND conname = 'fk_pausa_usuario') THEN
    ALTER TABLE "cronograma"."pausas_administrativas" ADD CONSTRAINT "fk_pausa_usuario" FOREIGN KEY ("id_usuario") REFERENCES "usuario"."usuarios"("id_usuario") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "cronograma"."pausas_administrativas" VALIDATE CONSTRAINT "fk_pausa_usuario";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_pausa_usuario';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"cronograma"."pausas_administrativas"'::regclass AND conname = 'fk_pausa_usuario_administrativo') THEN
    ALTER TABLE "cronograma"."pausas_administrativas" ADD CONSTRAINT "fk_pausa_usuario_administrativo" FOREIGN KEY ("id_usuario_administrativo") REFERENCES "usuario"."usuarios"("id_usuario") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "cronograma"."pausas_administrativas" VALIDATE CONSTRAINT "fk_pausa_usuario_administrativo";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_pausa_usuario_administrativo';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"cronograma"."recursos_contenido"'::regclass AND conname = 'fk_recurso_contenido') THEN
    ALTER TABLE "cronograma"."recursos_contenido" ADD CONSTRAINT "fk_recurso_contenido" FOREIGN KEY ("id_contenido") REFERENCES "cronograma"."contenidos"("id_contenido") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "cronograma"."recursos_contenido" VALIDATE CONSTRAINT "fk_recurso_contenido";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_recurso_contenido';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"cronograma"."recursos_modulos_destino"'::regclass AND conname = 'fk_rmd_modulo') THEN
    ALTER TABLE "cronograma"."recursos_modulos_destino" ADD CONSTRAINT "fk_rmd_modulo" FOREIGN KEY ("id_modulo") REFERENCES "cronograma"."modulos_sistema"("id_modulo") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "cronograma"."recursos_modulos_destino" VALIDATE CONSTRAINT "fk_rmd_modulo";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_rmd_modulo';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"cronograma"."recursos_modulos_destino"'::regclass AND conname = 'fk_rmd_recurso') THEN
    ALTER TABLE "cronograma"."recursos_modulos_destino" ADD CONSTRAINT "fk_rmd_recurso" FOREIGN KEY ("id_recurso") REFERENCES "cronograma"."recursos_contenido"("id_recurso") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "cronograma"."recursos_modulos_destino" VALIDATE CONSTRAINT "fk_rmd_recurso";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_rmd_recurso';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"cronograma"."unidades_temporales"'::regclass AND conname = 'fk_unidad_temporal_cronograma') THEN
    ALTER TABLE "cronograma"."unidades_temporales" ADD CONSTRAINT "fk_unidad_temporal_cronograma" FOREIGN KEY ("id_cronograma") REFERENCES "cronograma"."cronogramas"("id_cronograma") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "cronograma"."unidades_temporales" VALIDATE CONSTRAINT "fk_unidad_temporal_cronograma";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_unidad_temporal_cronograma';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."estado_sesiones"'::regclass AND conname = 'fk_estado_sesion') THEN
    ALTER TABLE "chat"."estado_sesiones" ADD CONSTRAINT "fk_estado_sesion" FOREIGN KEY ("id_sesion") REFERENCES "chat"."sesiones"("id_sesion") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."estado_sesiones" VALIDATE CONSTRAINT "fk_estado_sesion";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_estado_sesion';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."exportaciones"'::regclass AND conname = 'fk_exportacion_perfil') THEN
    ALTER TABLE "chat"."exportaciones" ADD CONSTRAINT "fk_exportacion_perfil" FOREIGN KEY ("id_usuario") REFERENCES "chat"."perfil_clinico"("id_usuario") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."exportaciones" VALIDATE CONSTRAINT "fk_exportacion_perfil";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_exportacion_perfil';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."exportaciones"'::regclass AND conname = 'fk_exportacion_solicitante') THEN
    ALTER TABLE "chat"."exportaciones" ADD CONSTRAINT "fk_exportacion_solicitante" FOREIGN KEY ("solicitado_por") REFERENCES "usuario"."usuarios"("id_usuario") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."exportaciones" VALIDATE CONSTRAINT "fk_exportacion_solicitante";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_exportacion_solicitante';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."flujo_conversacion"'::regclass AND conname = 'fk_flujo_creado_por') THEN
    ALTER TABLE "chat"."flujo_conversacion" ADD CONSTRAINT "fk_flujo_creado_por" FOREIGN KEY ("creado_por") REFERENCES "usuario"."usuarios"("id_usuario") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."flujo_conversacion" VALIDATE CONSTRAINT "fk_flujo_creado_por";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_flujo_creado_por';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."auditoria_arboles"'::regclass AND conname = 'fk_auditoria_arbol_actor') THEN
    ALTER TABLE "chat"."auditoria_arboles" ADD CONSTRAINT "fk_auditoria_arbol_actor" FOREIGN KEY ("id_actor") REFERENCES "usuario"."usuarios"("id_usuario") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."auditoria_arboles" VALIDATE CONSTRAINT "fk_auditoria_arbol_actor";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_auditoria_arbol_actor';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."auditoria_arboles"'::regclass AND conname = 'fk_auditoria_arbol_flujo') THEN
    ALTER TABLE "chat"."auditoria_arboles" ADD CONSTRAINT "fk_auditoria_arbol_flujo" FOREIGN KEY ("id_flujo") REFERENCES "chat"."flujo_conversacion"("id_flujo") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."auditoria_arboles" VALIDATE CONSTRAINT "fk_auditoria_arbol_flujo";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_auditoria_arbol_flujo';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."historial_nodos"'::regclass AND conname = 'fk_historial_interaccion') THEN
    ALTER TABLE "chat"."historial_nodos" ADD CONSTRAINT "fk_historial_interaccion" FOREIGN KEY ("id_interaccion") REFERENCES "chat"."interacciones"("id_interaccion") ON DELETE NO ACTION ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."historial_nodos" VALIDATE CONSTRAINT "fk_historial_interaccion";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_historial_interaccion';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."historial_nodos"'::regclass AND conname = 'fk_historial_nodo') THEN
    ALTER TABLE "chat"."historial_nodos" ADD CONSTRAINT "fk_historial_nodo" FOREIGN KEY ("id_nodo") REFERENCES "chat"."nodos"("id_nodo") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."historial_nodos" VALIDATE CONSTRAINT "fk_historial_nodo";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_historial_nodo';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."historial_nodos"'::regclass AND conname = 'fk_historial_nodo_destino') THEN
    ALTER TABLE "chat"."historial_nodos" ADD CONSTRAINT "fk_historial_nodo_destino" FOREIGN KEY ("id_nodo_destino") REFERENCES "chat"."nodos"("id_nodo") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."historial_nodos" VALIDATE CONSTRAINT "fk_historial_nodo_destino";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_historial_nodo_destino';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."historial_nodos"'::regclass AND conname = 'fk_historial_sesion') THEN
    ALTER TABLE "chat"."historial_nodos" ADD CONSTRAINT "fk_historial_sesion" FOREIGN KEY ("id_sesion") REFERENCES "chat"."sesiones"("id_sesion") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."historial_nodos" VALIDATE CONSTRAINT "fk_historial_sesion";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_historial_sesion';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."historial_nodos"'::regclass AND conname = 'fk_historial_usuario') THEN
    ALTER TABLE "chat"."historial_nodos" ADD CONSTRAINT "fk_historial_usuario" FOREIGN KEY ("id_usuario") REFERENCES "usuario"."usuarios"("id_usuario") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."historial_nodos" VALIDATE CONSTRAINT "fk_historial_usuario";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_historial_usuario';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."interacciones"'::regclass AND conname = 'fk_interaccion_nodo') THEN
    ALTER TABLE "chat"."interacciones" ADD CONSTRAINT "fk_interaccion_nodo" FOREIGN KEY ("id_nodo") REFERENCES "chat"."nodos"("id_nodo") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."interacciones" VALIDATE CONSTRAINT "fk_interaccion_nodo";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_interaccion_nodo';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."interacciones"'::regclass AND conname = 'fk_interaccion_sesion') THEN
    ALTER TABLE "chat"."interacciones" ADD CONSTRAINT "fk_interaccion_sesion" FOREIGN KEY ("id_sesion") REFERENCES "chat"."sesiones"("id_sesion") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."interacciones" VALIDATE CONSTRAINT "fk_interaccion_sesion";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_interaccion_sesion';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."nodos"'::regclass AND conname = 'fk_nodo_contenido') THEN
    ALTER TABLE "chat"."nodos" ADD CONSTRAINT "fk_nodo_contenido" FOREIGN KEY ("id_contenido") REFERENCES "cronograma"."contenidos"("id_contenido") ON DELETE SET NULL ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."nodos" VALIDATE CONSTRAINT "fk_nodo_contenido";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_nodo_contenido';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."nodos"'::regclass AND conname = 'fk_nodo_contenido_cronograma') THEN
    ALTER TABLE "chat"."nodos" ADD CONSTRAINT "fk_nodo_contenido_cronograma" FOREIGN KEY ("id_contenido_cronograma") REFERENCES "cronograma"."contenidos_cronograma"("id_contenido_cronograma") ON DELETE SET NULL ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."nodos" VALIDATE CONSTRAINT "fk_nodo_contenido_cronograma";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_nodo_contenido_cronograma';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."nodos"'::regclass AND conname = 'fk_nodo_creado_por') THEN
    ALTER TABLE "chat"."nodos" ADD CONSTRAINT "fk_nodo_creado_por" FOREIGN KEY ("creado_por") REFERENCES "usuario"."usuarios"("id_usuario") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."nodos" VALIDATE CONSTRAINT "fk_nodo_creado_por";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_nodo_creado_por';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."nodos"'::regclass AND conname = 'fk_nodo_flujo') THEN
    ALTER TABLE "chat"."nodos" ADD CONSTRAINT "fk_nodo_flujo" FOREIGN KEY ("id_flujo") REFERENCES "chat"."flujo_conversacion"("id_flujo") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."nodos" VALIDATE CONSTRAINT "fk_nodo_flujo";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_nodo_flujo';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."nodos"'::regclass AND conname = 'fk_nodo_tipo') THEN
    ALTER TABLE "chat"."nodos" ADD CONSTRAINT "fk_nodo_tipo" FOREIGN KEY ("id_tipo_nodo") REFERENCES "chat"."tipo_nodo"("id_tipo_nodo") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."nodos" VALIDATE CONSTRAINT "fk_nodo_tipo";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_nodo_tipo';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."perfil_clinico"'::regclass AND conname = 'fk_perfil_usuario') THEN
    ALTER TABLE "chat"."perfil_clinico" ADD CONSTRAINT "fk_perfil_usuario" FOREIGN KEY ("id_usuario") REFERENCES "usuario"."usuarios"("id_usuario") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."perfil_clinico" VALIDATE CONSTRAINT "fk_perfil_usuario";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_perfil_usuario';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."punto_control"'::regclass AND conname = 'fk_punto_control_nodo') THEN
    ALTER TABLE "chat"."punto_control" ADD CONSTRAINT "fk_punto_control_nodo" FOREIGN KEY ("id_nodo") REFERENCES "chat"."nodos"("id_nodo") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."punto_control" VALIDATE CONSTRAINT "fk_punto_control_nodo";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_punto_control_nodo';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."punto_control"'::regclass AND conname = 'fk_punto_control_usuario') THEN
    ALTER TABLE "chat"."punto_control" ADD CONSTRAINT "fk_punto_control_usuario" FOREIGN KEY ("id_usuario_responsable") REFERENCES "usuario"."usuarios"("id_usuario") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."punto_control" VALIDATE CONSTRAINT "fk_punto_control_usuario";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_punto_control_usuario';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."reglas_nodos"'::regclass AND conname = 'fk_regla_flujo') THEN
    ALTER TABLE "chat"."reglas_nodos" ADD CONSTRAINT "fk_regla_flujo" FOREIGN KEY ("id_flujo") REFERENCES "chat"."flujo_conversacion"("id_flujo") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."reglas_nodos" VALIDATE CONSTRAINT "fk_regla_flujo";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_regla_flujo';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."reglas_nodos"'::regclass AND conname = 'fk_regla_nodo_destino') THEN
    ALTER TABLE "chat"."reglas_nodos" ADD CONSTRAINT "fk_regla_nodo_destino" FOREIGN KEY ("id_nodo_destino", "id_flujo") REFERENCES "chat"."nodos"("id_nodo", "id_flujo") ON DELETE NO ACTION ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."reglas_nodos" VALIDATE CONSTRAINT "fk_regla_nodo_destino";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_regla_nodo_destino';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."reglas_nodos"'::regclass AND conname = 'fk_regla_nodo_origen') THEN
    ALTER TABLE "chat"."reglas_nodos" ADD CONSTRAINT "fk_regla_nodo_origen" FOREIGN KEY ("id_nodo_origen", "id_flujo") REFERENCES "chat"."nodos"("id_nodo", "id_flujo") ON DELETE NO ACTION ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."reglas_nodos" VALIDATE CONSTRAINT "fk_regla_nodo_origen";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_regla_nodo_origen';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."reglas_nodos"'::regclass AND conname = 'fk_regla_validacion') THEN
    ALTER TABLE "chat"."reglas_nodos" ADD CONSTRAINT "fk_regla_validacion" FOREIGN KEY ("id_regla_validacion") REFERENCES "chat"."reglas_validaciones"("id_regla_validacion") ON DELETE NO ACTION ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."reglas_nodos" VALIDATE CONSTRAINT "fk_regla_validacion";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_regla_validacion';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."respuestas"'::regclass AND conname = 'fk_respuesta_conectividad') THEN
    ALTER TABLE "chat"."respuestas" ADD CONSTRAINT "fk_respuesta_conectividad" FOREIGN KEY ("id_estado_conectividad") REFERENCES "chat"."estado_conectividad"("id_estado_conectividad") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."respuestas" VALIDATE CONSTRAINT "fk_respuesta_conectividad";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_respuesta_conectividad';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."respuestas"'::regclass AND conname = 'fk_respuesta_interaccion') THEN
    ALTER TABLE "chat"."respuestas" ADD CONSTRAINT "fk_respuesta_interaccion" FOREIGN KEY ("id_interaccion") REFERENCES "chat"."interacciones"("id_interaccion") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."respuestas" VALIDATE CONSTRAINT "fk_respuesta_interaccion";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_respuesta_interaccion';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."respuestas"'::regclass AND conname = 'fk_respuesta_nodo') THEN
    ALTER TABLE "chat"."respuestas" ADD CONSTRAINT "fk_respuesta_nodo" FOREIGN KEY ("id_nodo") REFERENCES "chat"."nodos"("id_nodo") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."respuestas" VALIDATE CONSTRAINT "fk_respuesta_nodo";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_respuesta_nodo';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."respuestas"'::regclass AND conname = 'fk_respuesta_tipo_entrada') THEN
    ALTER TABLE "chat"."respuestas" ADD CONSTRAINT "fk_respuesta_tipo_entrada" FOREIGN KEY ("id_tipo_entrada") REFERENCES "chat"."tipo_entrada"("id_tipo_entrada") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."respuestas" VALIDATE CONSTRAINT "fk_respuesta_tipo_entrada";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_respuesta_tipo_entrada';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."respuestas"'::regclass AND conname = 'fk_respuesta_tipo_respuesta') THEN
    ALTER TABLE "chat"."respuestas" ADD CONSTRAINT "fk_respuesta_tipo_respuesta" FOREIGN KEY ("id_tipo_respuesta") REFERENCES "chat"."tipo_respuesta"("id_tipo_respuesta") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."respuestas" VALIDATE CONSTRAINT "fk_respuesta_tipo_respuesta";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_respuesta_tipo_respuesta';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."sesiones"'::regclass AND conname = 'fk_sesion_flujo') THEN
    ALTER TABLE "chat"."sesiones" ADD CONSTRAINT "fk_sesion_flujo" FOREIGN KEY ("id_flujo_conversacional") REFERENCES "chat"."flujo_conversacion"("id_flujo") ON DELETE SET NULL ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."sesiones" VALIDATE CONSTRAINT "fk_sesion_flujo";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_sesion_flujo';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."sesiones"'::regclass AND conname = 'fk_sesion_flujo_version') THEN
    ALTER TABLE "chat"."sesiones" ADD CONSTRAINT "fk_sesion_flujo_version" FOREIGN KEY ("id_flujo_conversacional", "version_arbol_utilizada") REFERENCES "chat"."flujo_conversacion"("id_flujo", "version") ON DELETE NO ACTION ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."sesiones" VALIDATE CONSTRAINT "fk_sesion_flujo_version";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_sesion_flujo_version';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."sesiones"'::regclass AND conname = 'fk_sesion_nodo_actual') THEN
    ALTER TABLE "chat"."sesiones" ADD CONSTRAINT "fk_sesion_nodo_actual" FOREIGN KEY ("id_nodo_actual", "id_flujo_conversacional") REFERENCES "chat"."nodos"("id_nodo", "id_flujo") ON DELETE NO ACTION ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."sesiones" VALIDATE CONSTRAINT "fk_sesion_nodo_actual";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_sesion_nodo_actual';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."sesiones"'::regclass AND conname = 'fk_sesion_usuario') THEN
    ALTER TABLE "chat"."sesiones" ADD CONSTRAINT "fk_sesion_usuario" FOREIGN KEY ("id_usuario") REFERENCES "usuario"."usuarios"("id_usuario") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."sesiones" VALIDATE CONSTRAINT "fk_sesion_usuario";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_sesion_usuario';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."sincronizaciones"'::regclass AND conname = 'fk_precarga_flujo') THEN
    ALTER TABLE "chat"."sincronizaciones" ADD CONSTRAINT "fk_precarga_flujo" FOREIGN KEY ("id_flujo") REFERENCES "chat"."flujo_conversacion"("id_flujo") ON DELETE NO ACTION ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."sincronizaciones" VALIDATE CONSTRAINT "fk_precarga_flujo";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_precarga_flujo';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."sincronizaciones"'::regclass AND conname = 'fk_sync_sesion') THEN
    ALTER TABLE "chat"."sincronizaciones" ADD CONSTRAINT "fk_sync_sesion" FOREIGN KEY ("id_sesion") REFERENCES "chat"."sesiones"("id_sesion") ON DELETE SET NULL ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."sincronizaciones" VALIDATE CONSTRAINT "fk_sync_sesion";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_sync_sesion';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."sincronizaciones"'::regclass AND conname = 'fk_sync_unidad_temporal') THEN
    ALTER TABLE "chat"."sincronizaciones" ADD CONSTRAINT "fk_sync_unidad_temporal" FOREIGN KEY ("id_unidad_temporal") REFERENCES "cronograma"."unidades_temporales"("id_unidad_temporal") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."sincronizaciones" VALIDATE CONSTRAINT "fk_sync_unidad_temporal";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_sync_unidad_temporal';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."sincronizaciones"'::regclass AND conname = 'fk_sync_usuario') THEN
    ALTER TABLE "chat"."sincronizaciones" ADD CONSTRAINT "fk_sync_usuario" FOREIGN KEY ("id_usuario") REFERENCES "usuario"."usuarios"("id_usuario") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."sincronizaciones" VALIDATE CONSTRAINT "fk_sync_usuario";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_sync_usuario';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."tipo_terapia"'::regclass AND conname = 'fk_tipoterapia_admin') THEN
    ALTER TABLE "chat"."tipo_terapia" ADD CONSTRAINT "fk_tipoterapia_admin" FOREIGN KEY ("administrador_responsable") REFERENCES "usuario"."usuarios"("id_usuario") ON DELETE SET NULL ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."tipo_terapia" VALIDATE CONSTRAINT "fk_tipoterapia_admin";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_tipoterapia_admin';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."tipo_terapia"'::regclass AND conname = 'fk_tipoterapia_usuario') THEN
    ALTER TABLE "chat"."tipo_terapia" ADD CONSTRAINT "fk_tipoterapia_usuario" FOREIGN KEY ("id_usuario") REFERENCES "usuario"."usuarios"("id_usuario") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."tipo_terapia" VALIDATE CONSTRAINT "fk_tipoterapia_usuario";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_tipoterapia_usuario';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."eventos_sincronizacion"'::regclass AND conname = 'fk_evento_sync_sesion') THEN
    ALTER TABLE "chat"."eventos_sincronizacion" ADD CONSTRAINT "fk_evento_sync_sesion" FOREIGN KEY ("id_sesion") REFERENCES "chat"."sesiones"("id_sesion") ON DELETE NO ACTION ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."eventos_sincronizacion" VALIDATE CONSTRAINT "fk_evento_sync_sesion";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_evento_sync_sesion';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."eventos_sincronizacion"'::regclass AND conname = 'fk_evento_sync_usuario') THEN
    ALTER TABLE "chat"."eventos_sincronizacion" ADD CONSTRAINT "fk_evento_sync_usuario" FOREIGN KEY ("id_usuario") REFERENCES "usuario"."usuarios"("id_usuario") ON DELETE NO ACTION ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."eventos_sincronizacion" VALIDATE CONSTRAINT "fk_evento_sync_usuario";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_evento_sync_usuario';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."registro_errores"'::regclass AND conname = 'registro_errores_id_nodo_fkey') THEN
    ALTER TABLE "chat"."registro_errores" ADD CONSTRAINT "registro_errores_id_nodo_fkey" FOREIGN KEY ("id_nodo") REFERENCES "chat"."nodos"("id_nodo") ON DELETE SET NULL ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."registro_errores" VALIDATE CONSTRAINT "registro_errores_id_nodo_fkey";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'registro_errores_id_nodo_fkey';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."registro_errores"'::regclass AND conname = 'registro_errores_id_sesion_fkey') THEN
    ALTER TABLE "chat"."registro_errores" ADD CONSTRAINT "registro_errores_id_sesion_fkey" FOREIGN KEY ("id_sesion") REFERENCES "chat"."sesiones"("id_sesion") ON DELETE SET NULL ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."registro_errores" VALIDATE CONSTRAINT "registro_errores_id_sesion_fkey";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'registro_errores_id_sesion_fkey';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."registro_errores"'::regclass AND conname = 'registro_errores_id_usuario_fkey') THEN
    ALTER TABLE "chat"."registro_errores" ADD CONSTRAINT "registro_errores_id_usuario_fkey" FOREIGN KEY ("id_usuario") REFERENCES "usuario"."usuarios"("id_usuario") ON DELETE SET NULL ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."registro_errores" VALIDATE CONSTRAINT "registro_errores_id_usuario_fkey";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'registro_errores_id_usuario_fkey';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."eventos_seguimiento"'::regclass AND conname = 'eventos_seguimiento_id_intervencion_sos_fkey') THEN
    ALTER TABLE "chat"."eventos_seguimiento" ADD CONSTRAINT "eventos_seguimiento_id_intervencion_sos_fkey" FOREIGN KEY ("id_intervencion_sos") REFERENCES "chat"."intervenciones_sos"("id_intervencion") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."eventos_seguimiento" VALIDATE CONSTRAINT "eventos_seguimiento_id_intervencion_sos_fkey";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'eventos_seguimiento_id_intervencion_sos_fkey';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."eventos_seguimiento"'::regclass AND conname = 'eventos_seguimiento_id_sesion_fkey') THEN
    ALTER TABLE "chat"."eventos_seguimiento" ADD CONSTRAINT "eventos_seguimiento_id_sesion_fkey" FOREIGN KEY ("id_sesion") REFERENCES "chat"."sesiones"("id_sesion") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."eventos_seguimiento" VALIDATE CONSTRAINT "eventos_seguimiento_id_sesion_fkey";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'eventos_seguimiento_id_sesion_fkey';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."taxonomia_variables"'::regclass AND conname = 'taxonomia_variables_creado_por_fkey') THEN
    ALTER TABLE "chat"."taxonomia_variables" ADD CONSTRAINT "taxonomia_variables_creado_por_fkey" FOREIGN KEY ("creado_por") REFERENCES "usuario"."usuarios"("id_usuario") ON DELETE NO ACTION ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."taxonomia_variables" VALIDATE CONSTRAINT "taxonomia_variables_creado_por_fkey";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'taxonomia_variables_creado_por_fkey';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."taxonomia_versiones"'::regclass AND conname = 'taxonomia_versiones_id_actor_fkey') THEN
    ALTER TABLE "chat"."taxonomia_versiones" ADD CONSTRAINT "taxonomia_versiones_id_actor_fkey" FOREIGN KEY ("id_actor") REFERENCES "usuario"."usuarios"("id_usuario") ON DELETE NO ACTION ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."taxonomia_versiones" VALIDATE CONSTRAINT "taxonomia_versiones_id_actor_fkey";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'taxonomia_versiones_id_actor_fkey';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."variables_etiquetadas"'::regclass AND conname = 'variables_etiquetadas_id_interaccion_fkey') THEN
    ALTER TABLE "chat"."variables_etiquetadas" ADD CONSTRAINT "variables_etiquetadas_id_interaccion_fkey" FOREIGN KEY ("id_interaccion") REFERENCES "chat"."interacciones"("id_interaccion") ON DELETE NO ACTION ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."variables_etiquetadas" VALIDATE CONSTRAINT "variables_etiquetadas_id_interaccion_fkey";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'variables_etiquetadas_id_interaccion_fkey';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."variables_etiquetadas"'::regclass AND conname = 'variables_etiquetadas_id_nodo_fkey') THEN
    ALTER TABLE "chat"."variables_etiquetadas" ADD CONSTRAINT "variables_etiquetadas_id_nodo_fkey" FOREIGN KEY ("id_nodo") REFERENCES "chat"."nodos"("id_nodo") ON DELETE NO ACTION ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."variables_etiquetadas" VALIDATE CONSTRAINT "variables_etiquetadas_id_nodo_fkey";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'variables_etiquetadas_id_nodo_fkey';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."variables_etiquetadas"'::regclass AND conname = 'variables_etiquetadas_id_sesion_fkey') THEN
    ALTER TABLE "chat"."variables_etiquetadas" ADD CONSTRAINT "variables_etiquetadas_id_sesion_fkey" FOREIGN KEY ("id_sesion") REFERENCES "chat"."sesiones"("id_sesion") ON DELETE NO ACTION ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."variables_etiquetadas" VALIDATE CONSTRAINT "variables_etiquetadas_id_sesion_fkey";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'variables_etiquetadas_id_sesion_fkey';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."variables_etiquetadas"'::regclass AND conname = 'variables_etiquetadas_id_usuario_fkey') THEN
    ALTER TABLE "chat"."variables_etiquetadas" ADD CONSTRAINT "variables_etiquetadas_id_usuario_fkey" FOREIGN KEY ("id_usuario") REFERENCES "usuario"."usuarios"("id_usuario") ON DELETE NO ACTION ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."variables_etiquetadas" VALIDATE CONSTRAINT "variables_etiquetadas_id_usuario_fkey";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'variables_etiquetadas_id_usuario_fkey';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."variables_etiquetadas"'::regclass AND conname = 'variables_etiquetadas_id_variable_fkey') THEN
    ALTER TABLE "chat"."variables_etiquetadas" ADD CONSTRAINT "variables_etiquetadas_id_variable_fkey" FOREIGN KEY ("id_variable") REFERENCES "chat"."taxonomia_variables"("id_variable") ON DELETE NO ACTION ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."variables_etiquetadas" VALIDATE CONSTRAINT "variables_etiquetadas_id_variable_fkey";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'variables_etiquetadas_id_variable_fkey';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."variables_etiquetadas"'::regclass AND conname = 'variables_etiquetadas_version_taxonomia_fkey') THEN
    ALTER TABLE "chat"."variables_etiquetadas" ADD CONSTRAINT "variables_etiquetadas_version_taxonomia_fkey" FOREIGN KEY ("version_taxonomia") REFERENCES "chat"."taxonomia_versiones"("version") ON DELETE NO ACTION ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."variables_etiquetadas" VALIDATE CONSTRAINT "variables_etiquetadas_version_taxonomia_fkey";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'variables_etiquetadas_version_taxonomia_fkey';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."intervenciones_sos"'::regclass AND conname = 'intervenciones_sos_id_sesion_pausada_fkey') THEN
    ALTER TABLE "chat"."intervenciones_sos" ADD CONSTRAINT "intervenciones_sos_id_sesion_pausada_fkey" FOREIGN KEY ("id_sesion_pausada") REFERENCES "chat"."sesiones"("id_sesion") ON DELETE SET NULL ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."intervenciones_sos" VALIDATE CONSTRAINT "intervenciones_sos_id_sesion_pausada_fkey";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'intervenciones_sos_id_sesion_pausada_fkey';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."intervenciones_sos"'::regclass AND conname = 'intervenciones_sos_id_sesion_sos_fkey') THEN
    ALTER TABLE "chat"."intervenciones_sos" ADD CONSTRAINT "intervenciones_sos_id_sesion_sos_fkey" FOREIGN KEY ("id_sesion_sos") REFERENCES "chat"."sesiones"("id_sesion") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."intervenciones_sos" VALIDATE CONSTRAINT "intervenciones_sos_id_sesion_sos_fkey";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'intervenciones_sos_id_sesion_sos_fkey';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"chat"."intervenciones_sos"'::regclass AND conname = 'intervenciones_sos_id_usuario_fkey') THEN
    ALTER TABLE "chat"."intervenciones_sos" ADD CONSTRAINT "intervenciones_sos_id_usuario_fkey" FOREIGN KEY ("id_usuario") REFERENCES "usuario"."usuarios"("id_usuario") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "chat"."intervenciones_sos" VALIDATE CONSTRAINT "intervenciones_sos_id_usuario_fkey";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'intervenciones_sos_id_usuario_fkey';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"administrativo"."cohortes"'::regclass AND conname = 'fk_cohorte_cronograma') THEN
    ALTER TABLE "administrativo"."cohortes" ADD CONSTRAINT "fk_cohorte_cronograma" FOREIGN KEY ("id_cronograma") REFERENCES "cronograma"."cronogramas"("id_cronograma") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "administrativo"."cohortes" VALIDATE CONSTRAINT "fk_cohorte_cronograma";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_cohorte_cronograma';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"administrativo"."cohortes"'::regclass AND conname = 'fk_cohorte_creado_por') THEN
    ALTER TABLE "administrativo"."cohortes" ADD CONSTRAINT "fk_cohorte_creado_por" FOREIGN KEY ("creado_por") REFERENCES "usuario"."usuarios"("id_usuario") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "administrativo"."cohortes" VALIDATE CONSTRAINT "fk_cohorte_creado_por";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_cohorte_creado_por';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"administrativo"."cohortes"'::regclass AND conname = 'fk_cohorte_actualizado_por') THEN
    ALTER TABLE "administrativo"."cohortes" ADD CONSTRAINT "fk_cohorte_actualizado_por" FOREIGN KEY ("actualizado_por") REFERENCES "usuario"."usuarios"("id_usuario") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "administrativo"."cohortes" VALIDATE CONSTRAINT "fk_cohorte_actualizado_por";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_cohorte_actualizado_por';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"administrativo"."cohorte_participantes"'::regclass AND conname = 'fk_membresia_cohorte') THEN
    ALTER TABLE "administrativo"."cohorte_participantes" ADD CONSTRAINT "fk_membresia_cohorte" FOREIGN KEY ("id_cohorte") REFERENCES "administrativo"."cohortes"("id_cohorte") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "administrativo"."cohorte_participantes" VALIDATE CONSTRAINT "fk_membresia_cohorte";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_membresia_cohorte';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"administrativo"."cohorte_participantes"'::regclass AND conname = 'fk_membresia_usuario') THEN
    ALTER TABLE "administrativo"."cohorte_participantes" ADD CONSTRAINT "fk_membresia_usuario" FOREIGN KEY ("id_usuario") REFERENCES "usuario"."usuarios"("id_usuario") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "administrativo"."cohorte_participantes" VALIDATE CONSTRAINT "fk_membresia_usuario";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_membresia_usuario';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"administrativo"."cohorte_participantes"'::regclass AND conname = 'fk_membresia_actualizado_por') THEN
    ALTER TABLE "administrativo"."cohorte_participantes" ADD CONSTRAINT "fk_membresia_actualizado_por" FOREIGN KEY ("actualizado_por") REFERENCES "usuario"."usuarios"("id_usuario") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "administrativo"."cohorte_participantes" VALIDATE CONSTRAINT "fk_membresia_actualizado_por";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_membresia_actualizado_por';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"administrativo"."cohorte_participantes_historial"'::regclass AND conname = 'fk_historial_membresia') THEN
    ALTER TABLE "administrativo"."cohorte_participantes_historial" ADD CONSTRAINT "fk_historial_membresia" FOREIGN KEY ("id_cohorte_participante") REFERENCES "administrativo"."cohorte_participantes"("id_cohorte_participante") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "administrativo"."cohorte_participantes_historial" VALIDATE CONSTRAINT "fk_historial_membresia";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_historial_membresia';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"administrativo"."cohorte_participantes_historial"'::regclass AND conname = 'fk_historial_membresia_admin') THEN
    ALTER TABLE "administrativo"."cohorte_participantes_historial" ADD CONSTRAINT "fk_historial_membresia_admin" FOREIGN KEY ("id_usuario_administrativo") REFERENCES "usuario"."usuarios"("id_usuario") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "administrativo"."cohorte_participantes_historial" VALIDATE CONSTRAINT "fk_historial_membresia_admin";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_historial_membresia_admin';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"administrativo"."seudonimos_participante"'::regclass AND conname = 'fk_seudonimo_usuario') THEN
    ALTER TABLE "administrativo"."seudonimos_participante" ADD CONSTRAINT "fk_seudonimo_usuario" FOREIGN KEY ("id_usuario") REFERENCES "usuario"."usuarios"("id_usuario") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "administrativo"."seudonimos_participante" VALIDATE CONSTRAINT "fk_seudonimo_usuario";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_seudonimo_usuario';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"administrativo"."autorizaciones_transicion_modalidad"'::regclass AND conname = 'fk_autorizacion_cohorte') THEN
    ALTER TABLE "administrativo"."autorizaciones_transicion_modalidad" ADD CONSTRAINT "fk_autorizacion_cohorte" FOREIGN KEY ("id_cohorte") REFERENCES "administrativo"."cohortes"("id_cohorte") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "administrativo"."autorizaciones_transicion_modalidad" VALIDATE CONSTRAINT "fk_autorizacion_cohorte";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_autorizacion_cohorte';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"administrativo"."autorizaciones_transicion_modalidad"'::regclass AND conname = 'fk_autorizacion_admin') THEN
    ALTER TABLE "administrativo"."autorizaciones_transicion_modalidad" ADD CONSTRAINT "fk_autorizacion_admin" FOREIGN KEY ("id_usuario_administrativo") REFERENCES "usuario"."usuarios"("id_usuario") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "administrativo"."autorizaciones_transicion_modalidad" VALIDATE CONSTRAINT "fk_autorizacion_admin";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_autorizacion_admin';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"administrativo"."permisos_acceso_individual"'::regclass AND conname = 'fk_permiso_admin') THEN
    ALTER TABLE "administrativo"."permisos_acceso_individual" ADD CONSTRAINT "fk_permiso_admin" FOREIGN KEY ("id_usuario_administrativo") REFERENCES "usuario"."usuarios"("id_usuario") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "administrativo"."permisos_acceso_individual" VALIDATE CONSTRAINT "fk_permiso_admin";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_permiso_admin';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"administrativo"."permisos_acceso_individual"'::regclass AND conname = 'fk_permiso_participante') THEN
    ALTER TABLE "administrativo"."permisos_acceso_individual" ADD CONSTRAINT "fk_permiso_participante" FOREIGN KEY ("id_participante") REFERENCES "usuario"."usuarios"("id_usuario") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "administrativo"."permisos_acceso_individual" VALIDATE CONSTRAINT "fk_permiso_participante";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_permiso_participante';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"administrativo"."permisos_acceso_individual"'::regclass AND conname = 'fk_permiso_otorgante') THEN
    ALTER TABLE "administrativo"."permisos_acceso_individual" ADD CONSTRAINT "fk_permiso_otorgante" FOREIGN KEY ("otorgado_por") REFERENCES "usuario"."usuarios"("id_usuario") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "administrativo"."permisos_acceso_individual" VALIDATE CONSTRAINT "fk_permiso_otorgante";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_permiso_otorgante';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"administrativo"."alertas_gestion_admin"'::regclass AND conname = 'fk_alerta_gestion_cohorte') THEN
    ALTER TABLE "administrativo"."alertas_gestion_admin" ADD CONSTRAINT "fk_alerta_gestion_cohorte" FOREIGN KEY ("id_cohorte") REFERENCES "administrativo"."cohortes"("id_cohorte") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "administrativo"."alertas_gestion_admin" VALIDATE CONSTRAINT "fk_alerta_gestion_cohorte";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_alerta_gestion_cohorte';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"administrativo"."alertas_gestion_admin"'::regclass AND conname = 'fk_alerta_gestion_usuario') THEN
    ALTER TABLE "administrativo"."alertas_gestion_admin" ADD CONSTRAINT "fk_alerta_gestion_usuario" FOREIGN KEY ("atendida_por") REFERENCES "usuario"."usuarios"("id_usuario") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "administrativo"."alertas_gestion_admin" VALIDATE CONSTRAINT "fk_alerta_gestion_usuario";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_alerta_gestion_usuario';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"administrativo"."bitacora_auditoria"'::regclass AND conname = 'fk_bitacora_admin') THEN
    ALTER TABLE "administrativo"."bitacora_auditoria" ADD CONSTRAINT "fk_bitacora_admin" FOREIGN KEY ("id_usuario_administrativo") REFERENCES "usuario"."usuarios"("id_usuario") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "administrativo"."bitacora_auditoria" VALIDATE CONSTRAINT "fk_bitacora_admin";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_bitacora_admin';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"administrativo"."reportes_periodicos"'::regclass AND conname = 'fk_reporte_cohorte') THEN
    ALTER TABLE "administrativo"."reportes_periodicos" ADD CONSTRAINT "fk_reporte_cohorte" FOREIGN KEY ("id_cohorte") REFERENCES "administrativo"."cohortes"("id_cohorte") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "administrativo"."reportes_periodicos" VALIDATE CONSTRAINT "fk_reporte_cohorte";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_reporte_cohorte';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"administrativo"."reportes_periodicos"'::regclass AND conname = 'fk_reporte_unidad') THEN
    ALTER TABLE "administrativo"."reportes_periodicos" ADD CONSTRAINT "fk_reporte_unidad" FOREIGN KEY ("id_unidad_temporal") REFERENCES "cronograma"."unidades_temporales"("id_unidad_temporal") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "administrativo"."reportes_periodicos" VALIDATE CONSTRAINT "fk_reporte_unidad";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_reporte_unidad';
    END;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"administrativo"."snapshots_vista"'::regclass AND conname = 'fk_snapshot_cohorte') THEN
    ALTER TABLE "administrativo"."snapshots_vista" ADD CONSTRAINT "fk_snapshot_cohorte" FOREIGN KEY ("id_cohorte") REFERENCES "administrativo"."cohortes"("id_cohorte") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID;
    BEGIN
      ALTER TABLE "administrativo"."snapshots_vista" VALIDATE CONSTRAINT "fk_snapshot_cohorte";
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'FK % queda NOT VALID: hay filas huérfanas previas', 'fk_snapshot_cohorte';
    END;
  END IF;
END $$;

-- ----------------------------------------------------------------------------- 5. TRIGGERS (49)
CREATE OR REPLACE TRIGGER trg_sincronizar_estado_consentimiento BEFORE INSERT OR UPDATE OF estado_registro ON usuario.usuarios FOR EACH ROW EXECUTE FUNCTION usuario.fn_sincronizar_estado_consentimiento();
CREATE OR REPLACE TRIGGER trg_solo_un_consentimiento_vigente BEFORE INSERT OR UPDATE OF vigente ON usuario.consentimientos FOR EACH ROW EXECUTE FUNCTION usuario.fn_actualizar_consentimiento_vigente();
CREATE OR REPLACE TRIGGER trg_recurso_bloqueo_cronograma_activo BEFORE INSERT OR UPDATE OR DELETE ON cronograma.recursos_contenido FOR EACH ROW EXECUTE FUNCTION cronograma.fn_recurso_bloqueo_cronograma_activo();
CREATE OR REPLACE TRIGGER trg_encolar_limpieza_objeto_recurso AFTER DELETE OR UPDATE OF clave_almacenamiento ON cronograma.recursos_contenido FOR EACH ROW EXECUTE FUNCTION cronograma.fn_encolar_limpieza_objeto_recurso();
CREATE OR REPLACE TRIGGER trg_recurso_modulo_bloqueo_cronograma_activo BEFORE INSERT OR UPDATE OR DELETE ON cronograma.recursos_modulos_destino FOR EACH ROW EXECUTE FUNCTION cronograma.fn_recurso_bloqueo_cronograma_activo();
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'cronograma.recursos_contenido'::regclass AND tgname = 'trg_recurso_requiere_modulo') THEN
    CREATE CONSTRAINT TRIGGER trg_recurso_requiere_modulo AFTER INSERT OR UPDATE ON cronograma.recursos_contenido DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION cronograma.fn_recurso_requiere_modulo();
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'cronograma.recursos_modulos_destino'::regclass AND tgname = 'trg_recurso_requiere_modulo') THEN
    CREATE CONSTRAINT TRIGGER trg_recurso_requiere_modulo AFTER DELETE OR UPDATE ON cronograma.recursos_modulos_destino DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION cronograma.fn_recurso_requiere_modulo();
  END IF;
END $$;
CREATE OR REPLACE TRIGGER trg_bloquear_contenidos_al_activar_cronograma BEFORE UPDATE OF estado ON cronograma.cronogramas FOR EACH ROW EXECUTE FUNCTION cronograma.fn_bloquear_contenidos_al_activar_cronograma();
CREATE OR REPLACE TRIGGER trg_bloquear_contenido_al_asociar BEFORE INSERT OR UPDATE OF id_contenido, id_unidad_temporal ON cronograma.contenidos_cronograma FOR EACH ROW EXECUTE FUNCTION cronograma.fn_bloquear_contenido_al_asociar();
CREATE OR REPLACE TRIGGER trg_contenido_bloqueo_cronograma_activo BEFORE UPDATE OR DELETE ON cronograma.contenidos FOR EACH ROW EXECUTE FUNCTION cronograma.fn_contenido_bloqueo_cronograma_activo();
CREATE OR REPLACE TRIGGER trg_cronograma_usuario_validar_activo BEFORE INSERT OR UPDATE OF id_cronograma ON cronograma.cronogramas_usuario FOR EACH ROW EXECUTE FUNCTION cronograma.fn_cronograma_usuario_validar_activo();
CREATE OR REPLACE TRIGGER trg_evento_contenido_inmutable BEFORE UPDATE ON cronograma.eventos_contenido FOR EACH ROW EXECUTE FUNCTION cronograma.fn_evento_contenido_inmutable();
CREATE OR REPLACE TRIGGER trg_pausa_validar_rango BEFORE INSERT OR UPDATE OF id_usuario, id_cronograma_usuario, fecha_inicio_pausa ON cronograma.pausas_administrativas FOR EACH ROW EXECUTE FUNCTION cronograma.fn_pausa_validar_rango();
CREATE OR REPLACE TRIGGER trg_auditoria_arbol_inmutable BEFORE UPDATE OR DELETE ON chat.auditoria_arboles FOR EACH ROW EXECUTE FUNCTION chat.fn_auditoria_arbol_inmutable();
CREATE OR REPLACE TRIGGER trg_archivar_flujo_previo BEFORE INSERT OR UPDATE OF estado ON chat.flujo_conversacion FOR EACH ROW EXECUTE FUNCTION chat.fn_archivar_flujo_previo();
CREATE OR REPLACE TRIGGER trg_bloquear_borrado_flujo_publicado BEFORE DELETE ON chat.flujo_conversacion FOR EACH ROW EXECUTE FUNCTION chat.fn_bloquear_borrado_flujo_publicado();
CREATE OR REPLACE TRIGGER trg_sync_flujo_regla BEFORE INSERT OR UPDATE ON chat.reglas_nodos FOR EACH ROW EXECUTE FUNCTION chat.fn_sync_flujo_regla();
CREATE OR REPLACE TRIGGER trg_interacciones_inmutables BEFORE UPDATE OR DELETE ON chat.interacciones FOR EACH ROW EXECUTE FUNCTION chat.fn_bloquear_modificacion();
CREATE OR REPLACE TRIGGER trg_respuestas_inmutables BEFORE UPDATE OR DELETE ON chat.respuestas FOR EACH ROW EXECUTE FUNCTION chat.fn_bloquear_modificacion();
CREATE OR REPLACE TRIGGER trg_eventos_sincronizacion_inmutables BEFORE UPDATE OR DELETE ON chat.eventos_sincronizacion FOR EACH ROW EXECUTE FUNCTION chat.fn_bloquear_modificacion();
CREATE OR REPLACE TRIGGER trg_bloquear_edicion_historial BEFORE UPDATE OR DELETE ON chat.historial_nodos FOR EACH ROW EXECUTE FUNCTION chat.fn_bloquear_edicion_historial();
CREATE OR REPLACE TRIGGER trg_cohortes_reglas BEFORE INSERT OR UPDATE ON administrativo.cohortes FOR EACH ROW EXECUTE FUNCTION administrativo.fn_cohortes_reglas();
CREATE OR REPLACE TRIGGER trg_cohortes_fecha BEFORE UPDATE ON administrativo.cohortes FOR EACH ROW EXECUTE FUNCTION administrativo.fn_tocar_fecha_actualizacion();
CREATE OR REPLACE TRIGGER trg_cohortes_rol BEFORE INSERT OR UPDATE ON administrativo.cohortes FOR EACH ROW EXECUTE FUNCTION administrativo.fn_exigir_rol('creado_por', 'ADMINISTRATIVO', 'actualizado_por', 'ADMINISTRATIVO');
CREATE OR REPLACE TRIGGER trg_membresia_reglas BEFORE INSERT OR UPDATE ON administrativo.cohorte_participantes FOR EACH ROW EXECUTE FUNCTION administrativo.fn_membresia_reglas();
CREATE OR REPLACE TRIGGER trg_membresia_fecha BEFORE UPDATE ON administrativo.cohorte_participantes FOR EACH ROW EXECUTE FUNCTION administrativo.fn_tocar_fecha_actualizacion();
CREATE OR REPLACE TRIGGER trg_membresia_rol BEFORE INSERT OR UPDATE ON administrativo.cohorte_participantes FOR EACH ROW EXECUTE FUNCTION administrativo.fn_exigir_rol('actualizado_por', 'ADMINISTRATIVO');
CREATE OR REPLACE TRIGGER trg_membresia_historial AFTER INSERT OR UPDATE OF estado ON administrativo.cohorte_participantes FOR EACH ROW EXECUTE FUNCTION administrativo.fn_membresia_historial();
CREATE OR REPLACE TRIGGER trg_historial_rol BEFORE INSERT ON administrativo.cohorte_participantes_historial FOR EACH ROW EXECUTE FUNCTION administrativo.fn_exigir_rol('id_usuario_administrativo', 'ADMINISTRATIVO');
CREATE OR REPLACE TRIGGER trg_historial_membresia_no_update BEFORE UPDATE ON administrativo.cohorte_participantes_historial FOR EACH ROW EXECUTE FUNCTION administrativo.fn_bloquear_mutacion();
CREATE OR REPLACE TRIGGER trg_autorizacion_validar BEFORE INSERT ON administrativo.autorizaciones_transicion_modalidad FOR EACH ROW EXECUTE FUNCTION administrativo.fn_autorizacion_validar();
CREATE OR REPLACE TRIGGER trg_autorizacion_rol BEFORE INSERT ON administrativo.autorizaciones_transicion_modalidad FOR EACH ROW EXECUTE FUNCTION administrativo.fn_exigir_rol('id_usuario_administrativo', 'ADMINISTRATIVO');
CREATE OR REPLACE TRIGGER trg_alerta_rol BEFORE INSERT ON administrativo.alertas_gestion_admin FOR EACH ROW EXECUTE FUNCTION administrativo.fn_exigir_rol('atendida_por', 'ADMINISTRATIVO');
CREATE OR REPLACE TRIGGER trg_reporte_validar BEFORE INSERT OR UPDATE OF id_cohorte, id_unidad_temporal ON administrativo.reportes_periodicos FOR EACH ROW EXECUTE FUNCTION administrativo.fn_reporte_validar();
CREATE OR REPLACE TRIGGER trg_bitacora_no_truncate BEFORE TRUNCATE ON administrativo.bitacora_auditoria FOR EACH STATEMENT EXECUTE FUNCTION administrativo.fn_bloquear_mutacion();
CREATE OR REPLACE TRIGGER trg_alertas_inmutable BEFORE UPDATE OR DELETE ON administrativo.alertas_gestion_admin FOR EACH ROW EXECUTE FUNCTION administrativo.fn_bloquear_mutacion();
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'administrativo.alertas_gestion_admin'::regclass AND tgname = 'trg_alerta_exige_bitacora') THEN
    CREATE CONSTRAINT TRIGGER trg_alerta_exige_bitacora AFTER INSERT ON administrativo.alertas_gestion_admin DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION administrativo.fn_exigir_bitacora('id_alerta_gestion', 'GESTION_ALERTA');
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'administrativo.autorizaciones_transicion_modalidad'::regclass AND tgname = 'trg_autorizacion_exige_bitacora') THEN
    CREATE CONSTRAINT TRIGGER trg_autorizacion_exige_bitacora AFTER INSERT ON administrativo.autorizaciones_transicion_modalidad DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION administrativo.fn_exigir_bitacora('id_autorizacion', 'AUTORIZACION_TRANSICION');
  END IF;
END $$;
CREATE OR REPLACE TRIGGER trg_cronogramas_protege_cohorte BEFORE UPDATE OF estado ON cronograma.cronogramas FOR EACH ROW EXECUTE FUNCTION administrativo.fn_proteger_cronograma_con_cohorte_activa();
CREATE OR REPLACE TRIGGER trg_evento_sesion_finalizada AFTER UPDATE OF estado_actual ON chat.estado_sesiones FOR EACH ROW WHEN (NEW.estado_actual = 'COMPLETADA' AND OLD.estado_actual IS DISTINCT FROM NEW.estado_actual) EXECUTE FUNCTION chat.fn_registrar_evento_sesion_finalizada();
CREATE OR REPLACE TRIGGER trg_contenido_cronograma_asignar_cronograma BEFORE INSERT OR UPDATE OF id_unidad_temporal, id_cronograma ON cronograma.contenidos_cronograma FOR EACH ROW EXECUTE FUNCTION cronograma.fn_contenido_cronograma_asignar_cronograma();
CREATE OR REPLACE TRIGGER trg_taxonomia_versiones_inmutables BEFORE UPDATE OR DELETE ON chat.taxonomia_versiones FOR EACH ROW EXECUTE FUNCTION chat.fn_bloquear_modificacion();
CREATE OR REPLACE TRIGGER trg_taxonomia_variable_definicion_inmutable BEFORE UPDATE OR DELETE ON chat.taxonomia_variables FOR EACH ROW EXECUTE FUNCTION chat.fn_taxonomia_variable_definicion_inmutable();
CREATE OR REPLACE TRIGGER trg_variables_etiquetadas_inmutables BEFORE UPDATE OR DELETE ON chat.variables_etiquetadas FOR EACH ROW EXECUTE FUNCTION chat.fn_bloquear_modificacion();
CREATE OR REPLACE TRIGGER trg_bitacora_inmutable BEFORE UPDATE OR DELETE ON administrativo.bitacora_auditoria FOR EACH STATEMENT EXECUTE FUNCTION administrativo.fn_bloquear_mutacion();
CREATE OR REPLACE TRIGGER trg_cohortes_validar_membresias_al_activar BEFORE UPDATE OF estado ON administrativo.cohortes FOR EACH ROW WHEN (NEW.estado = 'ACTIVA' AND OLD.estado IS DISTINCT FROM NEW.estado) EXECUTE FUNCTION administrativo.fn_validar_membresias_al_activar_cohorte();
CREATE OR REPLACE TRIGGER trg_permiso_fecha BEFORE UPDATE ON administrativo.permisos_acceso_individual FOR EACH ROW EXECUTE FUNCTION administrativo.fn_tocar_fecha_actualizacion();
CREATE OR REPLACE TRIGGER trg_permiso_reglas BEFORE INSERT OR UPDATE ON administrativo.permisos_acceso_individual FOR EACH ROW EXECUTE FUNCTION administrativo.fn_permiso_individual_reglas();
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'administrativo.permisos_acceso_individual'::regclass AND tgname = 'trg_permiso_exige_bitacora') THEN
    CREATE CONSTRAINT TRIGGER trg_permiso_exige_bitacora AFTER INSERT OR UPDATE ON administrativo.permisos_acceso_individual DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION administrativo.fn_exigir_bitacora('id_permiso', 'GESTION_PERMISO_INDIVIDUAL');
  END IF;
END $$;
