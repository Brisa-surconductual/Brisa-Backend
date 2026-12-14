BEGIN;

-- Los registros anteriores mantienen su valor legado. El evento 1.1 solo
-- usa la respuesta efectivamente registrada por el estudiante.
ALTER TABLE chat.intervenciones_sos
    ALTER COLUMN nivel_craving DROP DEFAULT,
    ALTER COLUMN nivel_craving DROP NOT NULL,
    ADD COLUMN nivel_craving_reportado numeric,
    ADD CONSTRAINT ck_intervenciones_sos_craving_reportado
        CHECK (nivel_craving_reportado BETWEEN 0 AND 10);

CREATE OR REPLACE FUNCTION chat.fn_cerrar_intervencion_sos(
    p_id_intervencion uuid,
    p_estado chat.estado_intervencion_sos_enum
) RETURNS boolean
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
    v_ahora timestamptz := statement_timestamp();
    v chat.intervenciones_sos%ROWTYPE;
    v_estado chat.estado_intervencion_sos_enum := p_estado;
BEGIN
    IF p_estado IS NULL OR p_estado = 'EN_CURSO' THEN
        RAISE EXCEPTION 'Estado de cierre SOS no válido: %', p_estado;
    END IF;

    SELECT * INTO v FROM chat.intervenciones_sos
    WHERE id_intervencion = p_id_intervencion FOR UPDATE;
    IF NOT FOUND OR v.estado <> 'EN_CURSO' THEN
        RETURN false;
    END IF;

    IF v_ahora >= v.fecha_limite THEN
        v_estado := 'EXPIRADA';
    ELSIF v_estado = 'COMPLETA' AND NOT EXISTS (
        SELECT 1 FROM chat.estado_sesiones es
        WHERE es.id_sesion = v.id_sesion_sos AND es.estado_actual = 'COMPLETADA'
    ) THEN
        v_estado := 'INCOMPLETA';
    END IF;

    UPDATE chat.intervenciones_sos
       SET estado = v_estado,
           fecha_cierre = LEAST(v_ahora, v.fecha_limite),
           nivel_craving_reportado = (
               SELECT (e.valor #>> '{}')::numeric
               FROM chat.variables_etiquetadas e
               WHERE e.id_sesion = v.id_sesion_sos AND e.codigo_variable = 'NIVEL_CRAVING'
                 AND CASE WHEN jsonb_typeof(e.valor) = 'number'
                          THEN (e.valor #>> '{}')::numeric BETWEEN 0 AND 10 ELSE false END
               ORDER BY e.secuencia DESC LIMIT 1
           )
     WHERE id_intervencion = p_id_intervencion;

    INSERT INTO chat.eventos_seguimiento (
        id_sesion, id_usuario, modalidad, tipo_dependencia, tipo_craving,
        origen_evento, tipo_evento, id_intervencion_sos, timestamp
    ) VALUES (
        v.id_sesion_sos, v.id_usuario, 'SOS', NULL, v.tipo_craving,
        'SOS', 'CHAT_SOS_ACTIVADO', v.id_intervencion, v.fecha_activacion
    ) ON CONFLICT (id_sesion, origen_evento) DO NOTHING;
    RETURN true;
END;
$$;

CREATE TABLE seguimiento.consolidaciones_chat_pendientes (
    id_sesion uuid NOT NULL REFERENCES chat.sesiones (id_sesion) ON DELETE CASCADE,
    origen seguimiento.origen_consolidacion_enum NOT NULL,
    solicitud jsonb NOT NULL CHECK (jsonb_typeof(solicitud) = 'object'),
    proximo_barrido timestamptz NOT NULL,
    PRIMARY KEY (id_sesion, origen)
);
CREATE INDEX ix_consolidaciones_chat_pendientes_barrido
    ON seguimiento.consolidaciones_chat_pendientes (proximo_barrido, id_sesion);

ALTER TABLE seguimiento.bitacora_recalculo ADD COLUMN detalle_consolidacion jsonb;

ALTER TABLE seguimiento.sesiones_chat
    ADD COLUMN id_unidad_flujo uuid REFERENCES cronograma.unidades_temporales (id_unidad_temporal) ON DELETE RESTRICT;

-- RF-53: se fija la unidad del flujo al insertar, antes de que opere el trigger de inmutabilidad.
CREATE FUNCTION seguimiento.fn_consolidar_sesion_chat(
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
    IF v_actual.estado_cierre = 'ABANDONADA' AND p_estado_cierre = 'COMPLETADA' THEN
        v_estado := 'COMPLETADA';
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
    p_variables jsonb DEFAULT '[]'
) RETURNS TABLE (
    r_resultado seguimiento.resultado_consolidacion_enum,
    r_variables_nuevas integer,
    r_tipo_sesion seguimiento.tipo_sesion_enum,
    r_estado_cierre seguimiento.estado_cierre_sesion_enum
)
LANGUAGE sql SET search_path = pg_catalog AS $$
    SELECT *
    FROM seguimiento.fn_consolidar_sesion_chat(
        p_id_sesion, p_id_usuario, p_origen, p_estado_cierre, p_tipo_sesion,
        p_modalidad, p_tipo_dependencia, p_tipo_craving, p_fecha_inicio, p_fecha_fin,
        p_variables, NULL::uuid
    )
$$;

REVOKE ALL ON FUNCTION seguimiento.fn_consolidar_sesion_chat(
    uuid, uuid, seguimiento.origen_consolidacion_enum, seguimiento.estado_cierre_sesion_enum,
    seguimiento.tipo_sesion_enum, chat.modalidad_enum, chat.tipo_dependencia_enum,
    chat.tipo_craving_enum, timestamptz, timestamptz, jsonb, uuid
) FROM PUBLIC;

CREATE OR REPLACE FUNCTION seguimiento.fn_retroetiquetar_provisionales(p_limite integer DEFAULT 500)
RETURNS TABLE (r_tabla text, r_actualizados integer)
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE v_n integer;
BEGIN
    IF p_limite IS NULL OR p_limite <= 0 THEN
        RAISE EXCEPTION 'LIMITE_INVALIDO' USING ERRCODE = 'SG400';
    END IF;

    WITH objetivo AS (
        SELECT s.id_sesion, s.id_unidad_flujo, u.*
        FROM (SELECT * FROM seguimiento.sesiones_chat WHERE estado_unidad = 'PROVISIONAL'
              ORDER BY fecha_inicio LIMIT p_limite FOR UPDATE SKIP LOCKED) s
        CROSS JOIN LATERAL seguimiento.fn_asignar_unidad_temporal(s.id_usuario, s.fecha_inicio) u
        WHERE u.r_estado_unidad <> 'PROVISIONAL'
    )
    UPDATE seguimiento.sesiones_chat t
       SET id_unidad_temporal = CASE WHEN o.r_estado_unidad IN ('ASIGNADA', 'PROGRAMA_COMPLETADO')
               THEN COALESCE(o.id_unidad_flujo, o.r_id_unidad_temporal) ELSE o.r_id_unidad_temporal END,
           estado_unidad = o.r_estado_unidad, en_pausa = o.r_en_pausa
      FROM objetivo o WHERE t.id_sesion = o.id_sesion;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    r_tabla := 'sesiones_chat'; r_actualizados := v_n; RETURN NEXT;

    WITH objetivo AS (
        SELECT v.id_interaccion, v.indice_elemento, u.*
        FROM (SELECT * FROM seguimiento.variables_sesion WHERE estado_unidad = 'PROVISIONAL'
              ORDER BY timestamp_interaccion LIMIT p_limite FOR UPDATE SKIP LOCKED) v
        CROSS JOIN LATERAL seguimiento.fn_asignar_unidad_temporal(
            v.id_usuario, CASE WHEN v.fecha_corregida THEN v.fecha_creacion_origen ELSE v.timestamp_interaccion END) u
        WHERE u.r_estado_unidad <> 'PROVISIONAL'
    )
    UPDATE seguimiento.variables_sesion t
       SET id_unidad_temporal = o.r_id_unidad_temporal, estado_unidad = o.r_estado_unidad, en_pausa = o.r_en_pausa
      FROM objetivo o WHERE t.id_interaccion = o.id_interaccion AND t.indice_elemento = o.indice_elemento;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    r_tabla := 'variables_sesion'; r_actualizados := v_n; RETURN NEXT;

    WITH objetivo AS (
        SELECT e.id_entrada, u.*
        FROM (SELECT * FROM seguimiento.entradas_diario WHERE estado_unidad = 'PROVISIONAL' AND id_usuario IS NOT NULL
              ORDER BY fecha_hora_registro LIMIT p_limite FOR UPDATE SKIP LOCKED) e
        CROSS JOIN LATERAL seguimiento.fn_asignar_unidad_temporal(e.id_usuario, e.fecha_hora_registro) u
        WHERE u.r_estado_unidad <> 'PROVISIONAL'
    )
    UPDATE seguimiento.entradas_diario t
       SET id_unidad_temporal = o.r_id_unidad_temporal, estado_unidad = o.r_estado_unidad, en_pausa = o.r_en_pausa
      FROM objetivo o WHERE t.id_entrada = o.id_entrada;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    r_tabla := 'entradas_diario'; r_actualizados := v_n; RETURN NEXT;
END;
$$;

DO $$
DECLARE v_rol text;
BEGIN
    FOREACH v_rol IN ARRAY ARRAY['dev_backend', 'brisa_rw', 'dba'] LOOP
        IF EXISTS (SELECT FROM pg_roles WHERE rolname = v_rol) THEN
            EXECUTE format('GRANT SELECT ON chat.sesiones, chat.estado_sesiones, chat.flujo_conversacion,
                chat.nodos, chat.interacciones, chat.variables_etiquetadas, chat.intervenciones_sos TO %I', v_rol);
            EXECUTE format('GRANT UPDATE (estado, fecha_cierre, nivel_craving_reportado)
                ON chat.intervenciones_sos TO %I', v_rol);
            EXECUTE format('GRANT EXECUTE ON FUNCTION chat.fn_cerrar_intervencion_sos(uuid, chat.estado_intervencion_sos_enum) TO %I', v_rol);
            EXECUTE format('GRANT SELECT, INSERT, UPDATE (estado, entregado_en, proximo_envio_en)
                ON chat.eventos_seguimiento TO %I', v_rol);
            EXECUTE format('GRANT EXECUTE ON FUNCTION seguimiento.fn_consolidar_sesion_chat(
                uuid, uuid, seguimiento.origen_consolidacion_enum, seguimiento.estado_cierre_sesion_enum,
                seguimiento.tipo_sesion_enum, chat.modalidad_enum, chat.tipo_dependencia_enum,
                chat.tipo_craving_enum, timestamptz, timestamptz, jsonb, uuid
            ) TO %I', v_rol);
            EXECUTE format('GRANT SELECT, INSERT, UPDATE (proximo_barrido), DELETE ON seguimiento.consolidaciones_chat_pendientes TO %I', v_rol);
        END IF;
    END LOOP;
END;
$$;

COMMIT;
