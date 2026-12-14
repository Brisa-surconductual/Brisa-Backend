-- RF-53: cada respuesta que es dato se entrega a M-05 sin esperar al cierre.
-- Basta una señal por sesión: la consolidación solo agrega lo nuevo, así que
-- la respuesta siguiente rearma la misma fila con otro id_evento.
CREATE FUNCTION chat.fn_registrar_evento_variable() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
    INSERT INTO chat.eventos_seguimiento AS e (
        id_sesion, id_usuario, modalidad, tipo_dependencia, tipo_craving,
        origen_evento, tipo_evento, timestamp
    )
    SELECT s.id_sesion, s.id_usuario, s.modalidad_activa,
        CASE WHEN s.modalidad_activa = 'PERSONALIZADA' THEN s.tipo_dependencia END,
        CASE WHEN s.modalidad_activa = 'PERSONALIZADA' THEN s.tipo_craving END,
        'RESPUESTA', 'CHAT_VARIABLE_REGISTRADA', statement_timestamp()
    FROM chat.sesiones s
    -- El SOS se entrega al cerrar la intervención.
    WHERE s.id_sesion = NEW.id_sesion AND s.modalidad_activa <> 'SOS'
    ON CONFLICT (id_sesion, origen_evento) DO UPDATE
        SET id_evento = gen_random_uuid(), estado = 'ENCOLADO', entregado_en = NULL,
            timestamp = EXCLUDED.timestamp, proximo_envio_en = now();
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION chat.fn_registrar_evento_variable() FROM PUBLIC;

CREATE TRIGGER trg_evento_variable_registrada AFTER INSERT ON chat.variables_etiquetadas
    FOR EACH ROW EXECUTE FUNCTION chat.fn_registrar_evento_variable();

CREATE OR REPLACE FUNCTION seguimiento.fn_sesiones_chat_transicion() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
    v_fijas text[] := ARRAY['id_sesion', 'id_usuario', 'tipo_sesion', 'modalidad', 'tipo_dependencia',
                            'tipo_craving', 'fecha_inicio', 'fecha_creacion'];
    v_old jsonb := to_jsonb(OLD);
    v_new jsonb := to_jsonb(NEW);
BEGIN
    IF (SELECT bool_or(v_old -> c IS DISTINCT FROM v_new -> c) FROM unnest(v_fijas) c) THEN
        RAISE EXCEPTION 'REGISTRO_INMUTABLE' USING ERRCODE = 'SG403',
            DETAIL = 'los datos de identidad y perfil de la sesión consolidada no cambian';
    END IF;
    IF OLD.estado_cierre <> NEW.estado_cierre AND NOT (
           (OLD.estado_cierre = 'ABANDONADA' AND NEW.estado_cierre = 'COMPLETADA')
           OR (OLD.estado_cierre = 'EN_CURSO' AND NEW.estado_cierre IN ('COMPLETADA', 'ABANDONADA'))) THEN
        RAISE EXCEPTION 'TRANSICION_INVALIDA' USING ERRCODE = 'SG422',
            DETAIL = format('estado_cierre %s -> %s', OLD.estado_cierre, NEW.estado_cierre);
    END IF;
    IF OLD.origen <> NEW.origen AND OLD.estado_cierre = NEW.estado_cierre THEN
        RAISE EXCEPTION 'TRANSICION_INVALIDA' USING ERRCODE = 'SG422', DETAIL = 'origen solo cambia con ABANDONADA -> COMPLETADA';
    END IF;
    IF NEW.total_variables < OLD.total_variables OR NEW.fecha_fin < OLD.fecha_fin THEN
        RAISE EXCEPTION 'TRANSICION_INVALIDA' USING ERRCODE = 'SG422',
            DETAIL = 'total_variables y fecha_fin no retroceden';
    END IF;
    IF OLD.estado_unidad <> 'PROVISIONAL'
       AND (OLD.id_unidad_temporal IS DISTINCT FROM NEW.id_unidad_temporal
            OR OLD.estado_unidad <> NEW.estado_unidad OR OLD.en_pausa <> NEW.en_pausa) THEN
        RAISE EXCEPTION 'TRANSICION_INVALIDA' USING ERRCODE = 'SG422',
            DETAIL = 'la unidad solo se reasigna en un registro PROVISIONAL';
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION seguimiento.fn_consolidar_sesion_chat(
    p_id_sesion uuid,
    p_id_usuario uuid,
    p_origen seguimiento.origen_consolidacion_enum,
    p_estado_cierre seguimiento.estado_cierre_sesion_enum,
    p_tipo_sesion seguimiento.tipo_sesion_enum,
    p_modalidad chat.modalidad_enum,
    p_tipo_dependencia chat.tipo_dependencia_enum,
    p_tipo_craving chat.tipo_craving_enum,
    p_fecha_inicio timestamptz,
    p_fecha_fin timestamptz,
    p_variables jsonb,
    p_id_unidad_flujo uuid
) RETURNS TABLE (
    r_resultado seguimiento.resultado_consolidacion_enum,
    r_variables_nuevas integer,
    r_tipo_sesion seguimiento.tipo_sesion_enum,
    r_estado_cierre seguimiento.estado_cierre_sesion_enum
)
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
    v_actual seguimiento.sesiones_chat%ROWTYPE;
    v_unidad record;
    v_nuevas integer := 0;
    v_max_frecuencia numeric;
    v_estado seguimiento.estado_cierre_sesion_enum;
BEGIN
    IF p_variables IS NULL OR jsonb_typeof(p_variables) <> 'array' THEN
        RAISE EXCEPTION 'VARIABLES_INVALIDAS' USING ERRCODE = 'SG400', DETAIL = 'p_variables debe ser un arreglo JSON';
    END IF;
    PERFORM 1 FROM chat.sesiones s WHERE s.id_sesion = p_id_sesion AND s.id_usuario = p_id_usuario;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'SESION_NO_ENCONTRADA' USING ERRCODE = 'SG404',
            DETAIL = format('id_sesion=%s no existe para el usuario', p_id_sesion);
    END IF;

    SELECT (valor #>> '{}')::numeric INTO v_max_frecuencia
      FROM seguimiento.parametros WHERE tipo_parametro = 'RANGO_FRECUENCIA_DIARIA';

    SELECT * INTO v_actual FROM seguimiento.sesiones_chat WHERE id_sesion = p_id_sesion FOR UPDATE;

    IF NOT FOUND THEN
        SELECT * INTO v_unidad FROM seguimiento.fn_asignar_unidad_temporal(p_id_usuario, p_fecha_inicio);
        INSERT INTO seguimiento.sesiones_chat (
            id_sesion, id_usuario, tipo_sesion, estado_cierre, origen, modalidad, tipo_dependencia, tipo_craving,
            fecha_inicio, fecha_fin, total_variables, id_unidad_temporal, estado_unidad, en_pausa, id_unidad_flujo
        ) VALUES (
            p_id_sesion, p_id_usuario, p_tipo_sesion, p_estado_cierre, p_origen, p_modalidad, p_tipo_dependencia,
            p_tipo_craving, p_fecha_inicio, p_fecha_fin, 0,
            CASE WHEN v_unidad.r_estado_unidad IN ('ASIGNADA', 'PROGRAMA_COMPLETADO')
                 THEN COALESCE(p_id_unidad_flujo, v_unidad.r_id_unidad_temporal)
                 ELSE v_unidad.r_id_unidad_temporal END,
            v_unidad.r_estado_unidad, v_unidad.r_en_pausa, p_id_unidad_flujo
        )
        ON CONFLICT (id_sesion) DO NOTHING;
        IF NOT FOUND THEN
            -- Otra consolidación concurrente la insertó primero: sigue en modo actualización.
            SELECT * INTO v_actual FROM seguimiento.sesiones_chat WHERE id_sesion = p_id_sesion FOR UPDATE;
        END IF;
    END IF;
    IF v_actual.id_sesion IS NULL THEN
        v_estado := p_estado_cierre;
    ELSE
        v_estado := v_actual.estado_cierre;
    END IF;

    INSERT INTO seguimiento.variables_sesion (
        id_interaccion, indice_elemento, id_sesion, id_usuario, codigo_variable, valor, fuera_de_rango,
        timestamp_interaccion, fecha_creacion_origen, fecha_dia_local, estado_etiquetado,
        id_unidad_temporal, estado_unidad, en_pausa
    )
    SELECT x.id_interaccion, COALESCE(x.indice_elemento, 0), p_id_sesion, p_id_usuario, x.codigo, x.valor,
           x.codigo = 'FRECUENCIA_VAPEO' AND jsonb_typeof(x.valor) = 'number'
               AND (x.valor #>> '{}')::numeric > v_max_frecuencia,
           x.timestamp_interaccion, x.fecha_creacion_origen,
           seguimiento.fn_dia_local(x.timestamp_interaccion), -- el trigger lo recalcula
           x.estado_etiquetado, u.r_id_unidad_temporal, u.r_estado_unidad, u.r_en_pausa
    FROM jsonb_to_recordset(p_variables) AS x(
        id_interaccion uuid, indice_elemento smallint, codigo varchar, valor jsonb,
        timestamp_interaccion timestamptz, fecha_creacion_origen timestamptz,
        estado_etiquetado chat.estado_etiquetado_enum
    )
    CROSS JOIN LATERAL seguimiento.fn_asignar_unidad_temporal(
        p_id_usuario,
        CASE WHEN abs(extract(epoch FROM (x.timestamp_interaccion - x.fecha_creacion_origen))) > 86400
             THEN x.fecha_creacion_origen ELSE x.timestamp_interaccion END
    ) u
    ON CONFLICT (id_interaccion, indice_elemento) DO NOTHING;
    GET DIAGNOSTICS v_nuevas = ROW_COUNT;

    IF v_actual.id_sesion IS NULL THEN
        UPDATE seguimiento.sesiones_chat
           SET total_variables = (SELECT count(*) FROM seguimiento.variables_sesion WHERE id_sesion = p_id_sesion)
         WHERE id_sesion = p_id_sesion AND v_nuevas > 0;
        RETURN QUERY SELECT 'EXITOSA'::seguimiento.resultado_consolidacion_enum, v_nuevas, p_tipo_sesion, v_estado;
        RETURN;
    END IF;

    -- Ya consolidada: modo actualización ABANDONADA -> COMPLETADA o variables nuevas.
    IF (v_actual.estado_cierre = 'ABANDONADA' AND p_estado_cierre = 'COMPLETADA')
       OR (v_actual.estado_cierre = 'EN_CURSO' AND p_estado_cierre <> 'EN_CURSO') THEN
        v_estado := p_estado_cierre;
    END IF;
    IF v_estado = v_actual.estado_cierre AND v_nuevas = 0 THEN
        RETURN QUERY SELECT CASE WHEN v_actual.estado_cierre = 'COMPLETADA' AND p_estado_cierre = 'ABANDONADA'
                                 THEN 'OMITIDA' ELSE 'SIN_CAMBIOS' END::seguimiento.resultado_consolidacion_enum,
                            0, v_actual.tipo_sesion, v_actual.estado_cierre;
        RETURN;
    END IF;

    UPDATE seguimiento.sesiones_chat
       SET estado_cierre = v_estado,
           origen = CASE WHEN v_estado <> v_actual.estado_cierre THEN p_origen ELSE origen END,
           fecha_fin = GREATEST(fecha_fin, p_fecha_fin),
           total_variables = (SELECT count(*) FROM seguimiento.variables_sesion WHERE id_sesion = p_id_sesion)
     WHERE id_sesion = p_id_sesion;
    RETURN QUERY SELECT 'EXITOSA'::seguimiento.resultado_consolidacion_enum, v_nuevas, v_actual.tipo_sesion, v_estado;
END;
$$;
