BEGIN;

-- RF-68 registra el ingreso al chat sin cambiar la fecha de la última respuesta.
CREATE TABLE seguimiento.actividad_entrada_chat (
    id_usuario uuid PRIMARY KEY REFERENCES usuario.usuarios (id_usuario) ON DELETE CASCADE,
    fecha_ultima_entrada timestamptz NOT NULL
);

INSERT INTO seguimiento.dependencias_recalculo (indicador, fuente_evento, orden_ejecucion)
VALUES ('INACTIVIDAD', 'ENTRADA_CHAT', 10);

CREATE FUNCTION seguimiento.fn_registrar_entrada_chat(p_id_usuario uuid, p_id_sesion uuid)
RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
    v_fecha timestamptz;
BEGIN
    -- Comparte la exclusión mutua con la evaluación diaria de RF-68.
    PERFORM pg_advisory_xact_lock(hashtextextended(p_id_usuario::text, 68));
    v_fecha := clock_timestamp();

    INSERT INTO seguimiento.actividad_entrada_chat (id_usuario, fecha_ultima_entrada)
    VALUES (p_id_usuario, v_fecha)
    ON CONFLICT (id_usuario) DO UPDATE
        SET fecha_ultima_entrada = GREATEST(actividad_entrada_chat.fecha_ultima_entrada, EXCLUDED.fecha_ultima_entrada);

    IF EXISTS (
        SELECT FROM seguimiento.inactividad
        WHERE id_usuario = p_id_usuario AND estado_senal = 'ACTIVA'
          AND fecha_ultima_interaccion < seguimiento.fn_dia_local(v_fecha)
    ) THEN
        PERFORM r_id_trabajo FROM seguimiento.fn_encolar_recalculo(
            p_id_usuario, 'ENTRADA_CHAT', p_id_sesion, interval '0');
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION seguimiento.fn_registrar_entrada_chat(uuid, uuid) FROM PUBLIC;

DO $$
DECLARE rol text;
BEGIN
    FOREACH rol IN ARRAY ARRAY['dev_backend', 'brisa_app', 'brisa_rw', 'dba'] LOOP
        IF EXISTS (SELECT FROM pg_roles WHERE rolname = rol) THEN
            EXECUTE format('GRANT SELECT, INSERT, UPDATE ON seguimiento.actividad_entrada_chat TO %I', rol);
            EXECUTE format('GRANT EXECUTE ON FUNCTION seguimiento.fn_registrar_entrada_chat(uuid, uuid) TO %I', rol);
        END IF;
    END LOOP;
END;
$$;

COMMIT;
