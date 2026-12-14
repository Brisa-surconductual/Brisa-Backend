BEGIN;

-- El resultado de una evaluación por debajo del umbral también es definitivo.
CREATE TABLE seguimiento.evaluaciones_craving (
    id_registro_origen uuid PRIMARY KEY
);

INSERT INTO seguimiento.evaluaciones_craving (id_registro_origen)
SELECT id_registro_origen FROM seguimiento.episodios_craving
UNION
SELECT id_entrada FROM seguimiento.entradas_diario WHERE NOT deseo_no_seguro
UNION
SELECT s.id_sesion FROM seguimiento.sesiones_chat s
WHERE s.estado_cierre = 'COMPLETADA' AND (
    s.tipo_sesion = 'SOS' OR EXISTS (
        SELECT FROM seguimiento.variables_sesion v
        WHERE v.id_sesion = s.id_sesion AND v.codigo_variable = 'NIVEL_CRAVING'
    )
);

-- SOS conserva el umbral como evidencia. Los episodios publicados anteriormente quedan inmutables.
ALTER TABLE seguimiento.episodios_craving DROP CONSTRAINT ck_episodios_craving_umbral;
ALTER TABLE seguimiento.episodios_craving ADD CONSTRAINT ck_episodios_craving_umbral CHECK (
    origen = 'SOS' OR (umbral IS NOT NULL AND nivel > umbral)
);
ALTER TABLE seguimiento.episodios_craving ADD CONSTRAINT ck_episodios_craving_umbral_registrado
    CHECK (umbral IS NOT NULL) NOT VALID;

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
    v_sos numeric;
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
        SELECT e.id_alerta INTO v_id FROM seguimiento.episodios_craving e
        WHERE e.id_registro_origen = p_id_registro_origen;
        RETURN QUERY SELECT v_id;
        RETURN;
    END IF;

    -- Una sola lectura garantiza que ambos valores procedan de la misma versión observable.
    SELECT max((valor #>> '{}')::numeric) FILTER (WHERE tipo_parametro = 'CRAVING_ELEVADO'),
           max((valor #>> '{}')::numeric) FILTER (WHERE tipo_parametro = 'NIVEL_CRAVING_SOS')
    INTO v_umbral, v_sos FROM seguimiento.parametros
    WHERE tipo_parametro IN ('CRAVING_ELEVADO', 'NIVEL_CRAVING_SOS');
    v_parametros := jsonb_build_object(
        'CRAVING_ELEVADO', COALESCE(v_umbral, 3), 'NIVEL_CRAVING_SOS', COALESCE(v_sos, 3),
        'umbral_por_defecto', v_umbral IS NULL, 'nivel_sos_por_defecto', v_sos IS NULL);
    v_umbral := COALESCE(v_umbral, 3);
    v_sos := COALESCE(v_sos, 3);

    CASE p_origen
        WHEN 'DIARIO' THEN
            v_nivel := p_nivel_original;
            v_fuente := 'NUEVA_ENTRADA_DIARIO';
        WHEN 'CHAT' THEN
            v_nivel := seguimiento.fn_normalizar_craving_chat(p_nivel_original);
            v_fuente := 'NUEVA_SESION_CHAT';
        WHEN 'SOS' THEN
            v_nivel := GREATEST(v_sos, seguimiento.fn_normalizar_craving_chat(p_nivel_original));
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

    -- Sin identificador de la entrada, para conservar el anonimato tras la supresión del Diario.
    PERFORM seguimiento.fn_registrar_bitacora('DETECCION_ALERTA', p_id_usuario, v_fuente, NULL,
        jsonb_build_array(jsonb_build_object('indicador', 'EPISODIOS_CRAVING',
            'accion', CASE WHEN v_id IS NULL THEN 'SIN_EPISODIO' ELSE 'CREACION' END,
            'umbral_por_defecto', v_parametros->'umbral_por_defecto',
            'nivel_sos_por_defecto', v_parametros->'nivel_sos_por_defecto')), 'EXITOSO', 0);
    RETURN QUERY SELECT v_id;
END;
$$;

-- Una pausa agregada después de detectar el periodo puede reducir sus días a cero.
-- La decisión de resolver sigue dependiendo de una interacción, no de la pausa ni del umbral.
ALTER TABLE seguimiento.inactividad DROP CONSTRAINT ck_inactividad_valores;
ALTER TABLE seguimiento.inactividad ADD CONSTRAINT ck_inactividad_valores CHECK (
    dias_inactivo >= 0 AND umbral_usado > 0
);

CREATE OR REPLACE FUNCTION seguimiento.fn_inactividad_transicion() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
    v_mutables text[] := ARRAY['estado_senal', 'dias_inactivo', 'fecha_ultima_evaluacion', 'fecha_resolucion',
                               'timestamp_calculo', 'fecha_actualizacion'];
BEGIN
    IF OLD.estado_senal = 'RESUELTA' THEN
        IF NEW.estado_senal = 'ACTIVA' THEN
            RAISE EXCEPTION 'TRANSICION_INVALIDA' USING ERRCODE = 'SG422';
        END IF;
        RAISE EXCEPTION 'REGISTRO_INMUTABLE' USING ERRCODE = 'SG403';
    END IF;
    IF (to_jsonb(NEW) - v_mutables) IS DISTINCT FROM (to_jsonb(OLD) - v_mutables) THEN
        RAISE EXCEPTION 'REGISTRO_INMUTABLE' USING ERRCODE = 'SG403';
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION seguimiento.fn_evaluar_inactividad(
    p_id_usuario uuid, p_fecha_evaluacion date, p_fecha_ultima_interaccion date, p_dias_pausa integer DEFAULT 0
) RETURNS TABLE (r_accion text, r_id_alerta uuid)
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
    v_umbral integer;
    v_dias integer;
    v_activa seguimiento.inactividad%ROWTYPE;
    v_unidad record;
    v_id uuid;
    v_accion text;
    v_instante timestamptz := clock_timestamp();
BEGIN
    IF p_id_usuario IS NULL OR p_fecha_evaluacion IS NULL OR p_fecha_ultima_interaccion IS NULL
       OR p_fecha_ultima_interaccion > p_fecha_evaluacion OR COALESCE(p_dias_pausa, 0) < 0 THEN
        RAISE EXCEPTION 'EVALUACION_INVALIDA' USING ERRCODE = 'SG400';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended(p_id_usuario::text, 68));

    SELECT * INTO v_activa FROM seguimiento.inactividad
    WHERE id_usuario = p_id_usuario AND estado_senal = 'ACTIVA' FOR UPDATE;
    SELECT (valor #>> '{}')::integer INTO v_umbral FROM seguimiento.parametros WHERE tipo_parametro = 'INACTIVIDAD';
    v_dias := GREATEST(p_fecha_evaluacion - p_fecha_ultima_interaccion - COALESCE(p_dias_pausa, 0), 0);

    IF v_activa.id_alerta IS NOT NULL THEN
        IF p_fecha_evaluacion < v_activa.fecha_ultima_evaluacion
           OR p_fecha_ultima_interaccion <> v_activa.fecha_ultima_interaccion
           OR (p_fecha_evaluacion = v_activa.fecha_ultima_evaluacion AND v_activa.dias_inactivo = v_dias) THEN
            RETURN QUERY SELECT 'SIN_CAMBIO'::text, v_activa.id_alerta;
            RETURN;
        END IF;
        UPDATE seguimiento.inactividad SET dias_inactivo = v_dias,
            fecha_ultima_evaluacion = p_fecha_evaluacion, timestamp_calculo = v_instante
        WHERE id_alerta = v_activa.id_alerta;
        v_id := v_activa.id_alerta;
        v_accion := 'ACTUALIZACION';
    ELSIF v_dias >= COALESCE(v_umbral, 7) AND NOT EXISTS (
        SELECT FROM seguimiento.inactividad i
        WHERE i.id_usuario = p_id_usuario AND i.estado_senal = 'RESUELTA'
          AND seguimiento.fn_dia_local(i.fecha_resolucion) > p_fecha_ultima_interaccion
    ) THEN
        SELECT * INTO v_unidad FROM seguimiento.fn_asignar_unidad_temporal(p_id_usuario, v_instante);
        INSERT INTO seguimiento.inactividad (
            id_usuario, dias_inactivo, fecha_ultima_interaccion, fecha_ultima_evaluacion, umbral_usado,
            id_unidad_temporal, estado_unidad, version_regla, parametros_usados, referencia_datos_fuente
        ) VALUES (
            p_id_usuario, v_dias, p_fecha_ultima_interaccion, p_fecha_evaluacion, COALESCE(v_umbral, 7),
            v_unidad.r_id_unidad_temporal, v_unidad.r_estado_unidad, seguimiento.fn_regla_vigente('INACTIVIDAD'),
            jsonb_build_object('INACTIVIDAD', COALESCE(v_umbral, 7), 'umbral_por_defecto', v_umbral IS NULL),
            jsonb_build_object('fecha_ultima_interaccion', p_fecha_ultima_interaccion, 'dias_pausa', COALESCE(p_dias_pausa, 0))
        ) RETURNING id_alerta INTO v_id;
        v_accion := 'CREACION';
    ELSE
        RETURN QUERY SELECT 'SIN_CAMBIO'::text, NULL::uuid;
        RETURN;
    END IF;
    PERFORM seguimiento.fn_registrar_bitacora('DETECCION_ALERTA', p_id_usuario, 'RECALCULO_PROGRAMADO', NULL,
        jsonb_build_array(jsonb_build_object('indicador', 'INACTIVIDAD', 'accion', v_accion, 'id_alerta', v_id,
            'dias_inactivo', v_dias, 'umbral_por_defecto', v_umbral IS NULL)), 'EXITOSO', 0);
    RETURN QUERY SELECT v_accion, v_id;
END;
$$;

CREATE FUNCTION seguimiento.fn_resolver_inactividad(
    p_id_usuario uuid, p_fecha_interaccion timestamptz, p_fuente seguimiento.fuente_evento_enum
) RETURNS TABLE (r_id_alerta uuid)
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
    v_id uuid;
BEGIN
    PERFORM pg_advisory_xact_lock(hashtextextended(p_id_usuario::text, 68));
    UPDATE seguimiento.inactividad
       SET estado_senal = 'RESUELTA', fecha_resolucion = GREATEST(p_fecha_interaccion, fecha_deteccion),
           fecha_ultima_evaluacion = GREATEST(fecha_ultima_evaluacion, seguimiento.fn_dia_local(p_fecha_interaccion))
     WHERE id_usuario = p_id_usuario AND estado_senal = 'ACTIVA'
       AND seguimiento.fn_dia_local(p_fecha_interaccion) > fecha_ultima_interaccion
    RETURNING id_alerta INTO v_id;
    IF v_id IS NOT NULL THEN
        PERFORM seguimiento.fn_registrar_bitacora('DETECCION_ALERTA', p_id_usuario, p_fuente, NULL,
            jsonb_build_array(jsonb_build_object('indicador','INACTIVIDAD', 'accion','RESOLUCION', 'id_alerta',v_id)),
            'EXITOSO', 0);
        RETURN QUERY SELECT v_id;
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION seguimiento.fn_resolver_inactividad(p_id_usuario uuid, p_fecha_interaccion timestamptz)
RETURNS TABLE (r_id_alerta uuid)
LANGUAGE sql SET search_path = pg_catalog AS $$
    SELECT r_id_alerta FROM seguimiento.fn_resolver_inactividad(p_id_usuario, p_fecha_interaccion, NULL);
$$;

REVOKE ALL ON FUNCTION seguimiento.fn_resolver_inactividad(uuid, timestamptz, seguimiento.fuente_evento_enum) FROM PUBLIC;

DO $$
DECLARE rol text;
BEGIN
    FOREACH rol IN ARRAY ARRAY['dev_backend', 'brisa_app', 'brisa_rw', 'dba'] LOOP
        IF EXISTS (SELECT FROM pg_roles WHERE rolname = rol) THEN
            EXECUTE format('GRANT USAGE ON SCHEMA chat, usuario TO %I', rol);
            EXECUTE format('GRANT SELECT, INSERT ON seguimiento.evaluaciones_craving TO %I', rol);
            EXECUTE format('GRANT SELECT, INSERT ON seguimiento.inactividad TO %I', rol);
            EXECUTE format('GRANT UPDATE (estado_senal, dias_inactivo, fecha_ultima_evaluacion, fecha_resolucion, timestamp_calculo) ON seguimiento.inactividad TO %I', rol);
            EXECUTE format('GRANT EXECUTE ON FUNCTION seguimiento.fn_evaluar_inactividad(uuid, date, date, integer), seguimiento.fn_resolver_inactividad(uuid, timestamptz), seguimiento.fn_resolver_inactividad(uuid, timestamptz, seguimiento.fuente_evento_enum) TO %I', rol);
            EXECUTE format('GRANT SELECT (id_usuario, fecha_inicio, fecha_ultima_interaccion) ON chat.sesiones TO %I', rol);
            EXECUTE format('GRANT SELECT (id_usuario, rol, estado_cuenta) ON usuario.usuarios TO %I', rol);
            EXECUTE format('GRANT SELECT (id_usuario, fecha_inicio_programa, fecha_inicio_usuario) ON cronograma.cronogramas_usuario TO %I', rol);
        END IF;
    END LOOP;
    -- Los mismos eventos pasan por RF-57/58 antes de finalizar el trabajo de RF-56.
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'brisa_app') THEN
        GRANT SELECT (id_linea_base, id_usuario, frecuencia_consumo) ON usuario.linea_base TO brisa_app;
        GRANT SELECT (nombre_unidad, orden_unidad) ON cronograma.unidades_temporales TO brisa_app;
    END IF;
END;
$$;

COMMIT;
