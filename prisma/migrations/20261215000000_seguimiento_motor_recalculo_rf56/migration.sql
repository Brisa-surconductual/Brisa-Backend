BEGIN;

-- RF-56: un evento nuevo no espera el plazo de un reintento ni hereda sus intentos.
CREATE OR REPLACE FUNCTION seguimiento.fn_encolar_recalculo(
    p_id_usuario uuid,
    p_fuente seguimiento.fuente_evento_enum,
    p_id_registro uuid DEFAULT NULL,
    p_ventana interval DEFAULT interval '2 seconds'
) RETURNS TABLE (r_id_trabajo uuid, r_fusionado boolean)
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
    IF p_id_usuario IS NULL OR p_fuente IS NULL OR p_fuente = 'DESCONOCIDA' OR p_ventana < interval '0' THEN
        RAISE EXCEPTION 'EVENTO_NO_RECONOCIDO' USING ERRCODE = 'SG400', DETAIL = format('fuente=%s', p_fuente);
    END IF;
    RETURN QUERY
    INSERT INTO seguimiento.cola_recalculo AS c (id_usuario, fuentes, ids_registro_origen, disponible_desde)
    VALUES (p_id_usuario, ARRAY[p_fuente], CASE WHEN p_id_registro IS NULL THEN '{}'::uuid[] ELSE ARRAY[p_id_registro] END,
            now() + COALESCE(p_ventana, interval '0'))
    ON CONFLICT (id_usuario) WHERE estado IN ('PENDIENTE', 'ERROR_REINTENTO') DO UPDATE
       SET fuentes = ARRAY(SELECT DISTINCT f FROM unnest(c.fuentes || EXCLUDED.fuentes) f ORDER BY f),
           ids_registro_origen = ARRAY(SELECT DISTINCT i FROM unnest(c.ids_registro_origen || EXCLUDED.ids_registro_origen) i ORDER BY i),
           estado = 'PENDIENTE',
           intentos = CASE WHEN c.estado = 'ERROR_REINTENTO' THEN 0 ELSE c.intentos END,
           disponible_desde = CASE WHEN c.estado = 'ERROR_REINTENTO'
                                   THEN LEAST(c.disponible_desde, EXCLUDED.disponible_desde)
                                   ELSE c.disponible_desde END
    RETURNING c.id_trabajo, (c.xmax::text <> '0');
END;
$$;

-- Próximo cierre de unidad de cada usuario: lo escribe el motor y lo revisa cada minuto.
CREATE TABLE seguimiento.agenda_cierres (
    id_usuario uuid PRIMARY KEY REFERENCES usuario.usuarios (id_usuario) ON DELETE CASCADE,
    proximo_cierre timestamptz NOT NULL
);
CREATE INDEX ix_agenda_cierres_proximo ON seguimiento.agenda_cierres (proximo_cierre);
REVOKE ALL ON seguimiento.agenda_cierres FROM PUBLIC;

DO $$
DECLARE v_rol text;
BEGIN
    FOREACH v_rol IN ARRAY ARRAY['dev_backend', 'brisa_rw', 'dba', 'brisa_app'] LOOP
        IF EXISTS (SELECT FROM pg_roles WHERE rolname = v_rol) THEN
            EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON seguimiento.agenda_cierres TO %I', v_rol);
        END IF;
    END LOOP;
END;
$$;

COMMIT;
