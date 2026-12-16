BEGIN;

ALTER TABLE chat.intervenciones_sos
    DROP CONSTRAINT ck_intervenciones_sos_nivel,
    DROP CONSTRAINT ck_intervenciones_sos_craving_reportado,
    DROP COLUMN nivel_craving,
    DROP COLUMN nivel_craving_reportado,
    ADD COLUMN nivel_deseo_reportado smallint,
    ADD CONSTRAINT ck_intervenciones_sos_nivel_deseo_reportado
        CHECK (nivel_deseo_reportado BETWEEN 0 AND 10);

UPDATE chat.intervenciones_sos SET estado = 'INCOMPLETA' WHERE estado = 'EXPIRADA';
ALTER TABLE chat.intervenciones_sos ADD CONSTRAINT ck_intervenciones_sos_estado_v2
    CHECK (estado <> 'EXPIRADA');
COMMENT ON TYPE chat.estado_intervencion_sos_enum IS
    'RF-43 v2.0: EXPIRADA es obsoleto. El vencimiento y el abandono se guardan como INCOMPLETA.';

CREATE OR REPLACE FUNCTION chat.fn_cerrar_intervencion_sos(
    p_id_intervencion uuid,
    p_estado chat.estado_intervencion_sos_enum
) RETURNS boolean
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
    v_intervencion chat.intervenciones_sos%ROWTYPE;
    v_ahora timestamptz;
    v_estado chat.estado_intervencion_sos_enum := 'INCOMPLETA';
BEGIN
    IF p_estado IS NULL OR p_estado = 'EN_CURSO' THEN
        RAISE EXCEPTION 'Estado de cierre SOS no válido: %', p_estado;
    END IF;

    SELECT * INTO v_intervencion FROM chat.intervenciones_sos
    WHERE id_intervencion = p_id_intervencion FOR UPDATE;
    IF NOT FOUND OR v_intervencion.estado <> 'EN_CURSO' THEN
        RETURN false;
    END IF;

    v_ahora := clock_timestamp();
    IF p_estado = 'COMPLETA' AND EXISTS (
        SELECT 1 FROM chat.estado_sesiones
        WHERE id_sesion = v_intervencion.id_sesion_sos AND estado_actual = 'COMPLETADA'
    ) THEN
        v_estado := 'COMPLETA';
    END IF;

    UPDATE chat.intervenciones_sos
       SET estado = v_estado,
           fecha_cierre = LEAST(v_ahora, v_intervencion.fecha_limite),
           nivel_deseo_reportado = (
               SELECT (e.valor #>> '{}')::numeric::smallint
               FROM chat.variables_etiquetadas e
               WHERE e.id_sesion = v_intervencion.id_sesion_sos AND e.codigo_variable = 'NIVEL_CRAVING'
                 AND CASE WHEN jsonb_typeof(e.valor) = 'number'
                          THEN (e.valor #>> '{}')::numeric BETWEEN 0 AND 10
                           AND mod((e.valor #>> '{}')::numeric, 1) = 0
                          ELSE false END
               ORDER BY e.secuencia DESC LIMIT 1
           )
     WHERE id_intervencion = p_id_intervencion;

    INSERT INTO chat.eventos_seguimiento (
        id_sesion, id_usuario, modalidad, tipo_dependencia, tipo_craving,
        origen_evento, tipo_evento, id_intervencion_sos, timestamp
    ) VALUES (
        v_intervencion.id_sesion_sos, v_intervencion.id_usuario, 'SOS', NULL, v_intervencion.tipo_craving,
        'SOS', 'CHAT_SOS_ACTIVADO', v_intervencion.id_intervencion, v_intervencion.fecha_activacion
    ) ON CONFLICT (id_sesion, origen_evento) DO NOTHING;
    RETURN true;
END;
$$;

DO $$
DECLARE v_rol text;
BEGIN
    FOREACH v_rol IN ARRAY ARRAY['dev_backend', 'brisa_app', 'brisa_rw', 'dba'] LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = v_rol) THEN
            EXECUTE format('GRANT SELECT (nivel_deseo_reportado), UPDATE (estado, fecha_cierre, nivel_deseo_reportado)
                ON chat.intervenciones_sos TO %I', v_rol);
        END IF;
    END LOOP;
END;
$$;

-- RF-63 conserva el episodio SOS aunque el estudiante omita la escala.
ALTER TABLE seguimiento.episodios_craving ALTER COLUMN nivel DROP NOT NULL;
ALTER TABLE seguimiento.episodios_craving ADD CONSTRAINT ck_episodios_craving_nivel_informado
    CHECK (nivel IS NOT NULL OR (origen = 'SOS' AND nivel_original IS NULL));

CREATE OR REPLACE FUNCTION seguimiento.fn_registrar_episodio_craving(
    p_id_usuario uuid,
    p_origen seguimiento.origen_episodio_enum,
    p_id_registro_origen uuid,
    p_nivel_original numeric,
    p_fecha timestamptz
) RETURNS TABLE (r_id_alerta uuid)
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
    v_umbral numeric;
    v_nivel numeric;
    v_unidad record;
    v_id uuid;
    v_fuente seguimiento.fuente_evento_enum;
    v_parametros jsonb;
BEGIN
    IF p_id_usuario IS NULL OR p_origen IS NULL OR p_id_registro_origen IS NULL OR p_fecha IS NULL THEN
        RAISE EXCEPTION 'EPISODIO_INVALIDO' USING ERRCODE = 'SG400';
    END IF;
    IF (p_origen = 'DIARIO' AND (p_nivel_original IS NULL OR p_nivel_original NOT BETWEEN 1 AND 5))
       OR (p_origen = 'CHAT' AND p_nivel_original IS NULL)
       OR (p_origen <> 'DIARIO' AND p_nivel_original NOT BETWEEN 0 AND 10) THEN
        RAISE EXCEPTION 'NIVEL_INVALIDO' USING ERRCODE = 'SG400';
    END IF;

    INSERT INTO seguimiento.evaluaciones_craving VALUES (p_id_registro_origen)
    ON CONFLICT (id_registro_origen) DO NOTHING;
    IF NOT FOUND THEN
        SELECT id_alerta INTO v_id FROM seguimiento.episodios_craving
        WHERE id_registro_origen = p_id_registro_origen;
        RETURN QUERY SELECT v_id;
        RETURN;
    END IF;

    SELECT (valor #>> '{}')::numeric INTO v_umbral FROM seguimiento.parametros
    WHERE tipo_parametro = 'CRAVING_ELEVADO';
    v_parametros := jsonb_build_object(
        'CRAVING_ELEVADO', COALESCE(v_umbral, 3), 'umbral_por_defecto', v_umbral IS NULL);
    v_umbral := COALESCE(v_umbral, 3);

    CASE p_origen
        WHEN 'DIARIO' THEN
            v_nivel := p_nivel_original;
            v_fuente := 'NUEVA_ENTRADA_DIARIO';
        WHEN 'CHAT' THEN
            v_nivel := seguimiento.fn_normalizar_craving_chat(p_nivel_original);
            v_fuente := 'NUEVA_SESION_CHAT';
        WHEN 'SOS' THEN
            v_nivel := CASE WHEN p_nivel_original IS NOT NULL
                            THEN seguimiento.fn_normalizar_craving_chat(p_nivel_original) END;
            v_fuente := 'SOS_ACTIVADO';
    END CASE;

    IF p_origen = 'SOS' OR v_nivel > v_umbral THEN
        SELECT * INTO v_unidad FROM seguimiento.fn_asignar_unidad_temporal(p_id_usuario, p_fecha);
        INSERT INTO seguimiento.episodios_craving (
            id_usuario, origen, id_registro_origen, nivel, nivel_original, umbral, fecha_episodio,
            id_unidad_temporal, estado_unidad, version_regla, parametros_usados, referencia_datos_fuente
        ) VALUES (
            p_id_usuario, p_origen, p_id_registro_origen, v_nivel, p_nivel_original, v_umbral, p_fecha,
            v_unidad.r_id_unidad_temporal, v_unidad.r_estado_unidad, seguimiento.fn_regla_vigente('EPISODIOS_CRAVING'),
            v_parametros, jsonb_build_object('origen', p_origen, 'id_registro_origen', p_id_registro_origen)
        ) RETURNING id_alerta INTO v_id;
    END IF;

    PERFORM seguimiento.fn_registrar_bitacora('DETECCION_ALERTA', p_id_usuario, v_fuente, NULL,
        jsonb_build_array(jsonb_build_object('indicador', 'EPISODIOS_CRAVING',
            'accion', CASE WHEN v_id IS NULL THEN 'SIN_EPISODIO' ELSE 'CREACION' END,
            'umbral_por_defecto', v_parametros->'umbral_por_defecto')), 'EXITOSO', 0);
    RETURN QUERY SELECT v_id;
END;
$$;

COMMIT;
