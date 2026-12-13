-- RF-79: el control optimista y el no-op deben resolverse con el mismo bloqueo.
-- El catálogo, las validaciones y el historial pertenecen al esquema existente.
CREATE OR REPLACE FUNCTION seguimiento.fn_actualizar_parametro(
    p_tipo text,
    p_valor_nuevo jsonb,
    p_valor_anterior_esperado jsonb,
    p_id_admin uuid
) RETURNS TABLE (
    r_tipo_parametro seguimiento.tipo_parametro_enum,
    r_valor jsonb,
    r_version integer,
    r_fecha_actualizacion timestamptz
)
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
    v_actual seguimiento.parametros%ROWTYPE;
BEGIN
    IF p_id_admin IS NULL OR NOT seguimiento.fn_es_rol_configurador(p_id_admin) THEN
        RAISE EXCEPTION 'No tiene permisos para configurar umbrales de seguimiento.' USING ERRCODE = 'SG403';
    END IF;

    SELECT * INTO v_actual FROM seguimiento.parametros WHERE tipo_parametro::text = p_tipo FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'El tipo de umbral seleccionado no existe.' USING ERRCODE = 'SG404';
    END IF;

    IF NOT COALESCE(seguimiento.fn_validar_valor_parametro(v_actual.tipo_parametro, p_valor_nuevo), false) THEN
        RAISE EXCEPTION 'El valor del umbral no es válido. Verifique el rango permitido.' USING ERRCODE = 'SG400';
    END IF;

    IF p_valor_anterior_esperado IS DISTINCT FROM v_actual.valor THEN
        RAISE EXCEPTION 'El valor del parámetro cambió; recargue y vuelva a intentarlo.' USING ERRCODE = 'SG409';
    END IF;

    IF p_valor_nuevo IS NOT DISTINCT FROM v_actual.valor THEN
        RETURN QUERY SELECT v_actual.tipo_parametro, v_actual.valor, v_actual.version, v_actual.fecha_actualizacion;
        RETURN;
    END IF;

    RETURN QUERY
    UPDATE seguimiento.parametros AS p
       SET valor = p_valor_nuevo, actualizado_por = p_id_admin
     WHERE p.tipo_parametro = v_actual.tipo_parametro
    RETURNING p.tipo_parametro, p.valor, p.version, p.fecha_actualizacion;
END;
$$;
