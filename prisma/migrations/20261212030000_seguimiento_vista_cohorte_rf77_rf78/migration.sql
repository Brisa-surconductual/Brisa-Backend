BEGIN;

ALTER TABLE seguimiento.vista_cohorte
  ADD COLUMN craving_promedio numeric(3, 2) CHECK (craving_promedio BETWEEN 1 AND 5),
  ADD COLUMN alertas_generadas jsonb NOT NULL DEFAULT '{}',
  ADD COLUMN id_ultima_unidad_transcurrida uuid,
  ADD COLUMN tiene_datos boolean NOT NULL DEFAULT false;

-- La resolución inversa pertenece a M-08 y nunca crea seudónimos.
CREATE FUNCTION administrativo.fn_participantes_seguimiento(p_codigos text[], p_id_usuario uuid DEFAULT NULL)
RETURNS TABLE (codigo_participante varchar, id_usuario uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
    SELECT s.codigo_participante, s.id_usuario
    FROM administrativo.seudonimos_participante s
    JOIN usuario.usuarios u ON u.id_usuario = s.id_usuario AND u.rol = 'ESTUDIANTE'
    WHERE (p_codigos IS NOT NULL AND s.codigo_participante = ANY(p_codigos))
       OR (p_id_usuario IS NOT NULL AND s.id_usuario = p_id_usuario);
$$;

-- RF-78 lee indicadores persistidos. La publicación es atómica y conserva
-- la última fotografía de las cohortes que pasaron a INACTIVA.
CREATE OR REPLACE FUNCTION seguimiento.fn_actualizar_vista_cohorte() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    v_total integer;
    v_ahora timestamptz := statement_timestamp();
BEGIN
    PERFORM pg_advisory_xact_lock(78, 1);

    DELETE FROM seguimiento.vista_cohorte v USING administrativo.cohortes c
    WHERE c.id_cohorte = v.id_cohorte AND (c.estado = 'ACTIVA' OR c.fecha_eliminacion IS NOT NULL);

    WITH cohortes AS MATERIALIZED (
        SELECT c.id_cohorte, c.id_cronograma
        FROM administrativo.cohortes c
        JOIN cronograma.cronogramas cr USING (id_cronograma)
        WHERE c.estado = 'ACTIVA' AND c.fecha_eliminacion IS NULL AND cr.estado = 'ACTIVO'
    ), miembros AS MATERIALIZED (
        SELECT c.id_cohorte, c.id_cronograma, p.id_usuario,
               COALESCE(t.modalidad, 'GRUPAL') AS modalidad
        FROM cohortes c
        JOIN administrativo.cohorte_participantes p ON p.id_cohorte = c.id_cohorte AND p.estado = 'ACTIVO'
        JOIN usuario.usuarios u ON u.id_usuario = p.id_usuario AND u.rol = 'ESTUDIANTE' AND u.estado_cuenta = 'ACTIVA'
        LEFT JOIN chat.tipo_terapia t ON t.id_usuario = p.id_usuario
          AND t.fecha_vigencia_desde <= v_ahora AND t.fecha_vigencia_hasta IS NULL
    ), unidades_cerradas AS MATERIALIZED (
        SELECT m.id_cohorte, m.id_usuario, m.modalidad, un.id_unidad_temporal, un.orden_unidad
        FROM miembros m
        CROSS JOIN LATERAL cronograma.fn_unidades_efectivas_usuario(m.id_usuario) efectiva
        JOIN cronograma.unidades_temporales un ON un.id_unidad_temporal = efectiva.id_unidad_temporal
          AND un.id_cronograma = m.id_cronograma
        WHERE efectiva.fin_instante <= v_ahora
    ), horizonte AS (
        SELECT DISTINCT ON (id_cohorte) id_cohorte, id_unidad_temporal
        FROM unidades_cerradas ORDER BY id_cohorte, orden_unidad DESC, id_unidad_temporal
    ), valores AS MATERIALIZED (
        SELECT m.id_cohorte, NULL::uuid AS id_unidad_temporal, m.id_usuario, m.modalidad,
               n.nivel, a.indice, NULL::numeric AS craving
        FROM miembros m
        LEFT JOIN LATERAL (
            SELECT np.nivel FROM seguimiento.niveles_progreso np
            JOIN cronograma.unidades_temporales u ON u.id_unidad_temporal = np.id_unidad_temporal
            WHERE np.id_usuario = m.id_usuario AND u.id_cronograma = m.id_cronograma
            ORDER BY u.orden_unidad DESC, np.id_unidad_temporal LIMIT 1
        ) n ON true
        LEFT JOIN LATERAL (
            SELECT ag.indice FROM seguimiento.adherencia_global ag
            JOIN cronograma.unidades_temporales u ON u.id_unidad_temporal = ag.id_unidad_temporal
            WHERE ag.id_usuario = m.id_usuario AND u.id_cronograma = m.id_cronograma
            ORDER BY u.orden_unidad DESC, ag.id_unidad_temporal LIMIT 1
        ) a ON true
        UNION ALL
        SELECT u.id_cohorte, u.id_unidad_temporal, u.id_usuario, u.modalidad, n.nivel, a.indice, c.promedio
        FROM unidades_cerradas u
        LEFT JOIN seguimiento.niveles_progreso n USING (id_usuario, id_unidad_temporal)
        LEFT JOIN seguimiento.adherencia_global a ON a.id_usuario = u.id_usuario
          AND a.id_unidad_temporal = u.id_unidad_temporal AND a.tipo_valor = 'DEFINITIVO'
        LEFT JOIN seguimiento.craving_unidad c ON c.id_usuario = u.id_usuario AND c.id_unidad_temporal = u.id_unidad_temporal
    ), agregados AS (
        SELECT id_cohorte, id_unidad_temporal, modalidad, count(*)::int AS total,
               round(avg(indice), 1) AS adherencia, round(avg(craving), 2) AS craving,
               jsonb_strip_nulls(jsonb_build_object(
                   'INICIAL', NULLIF(count(*) FILTER (WHERE nivel = 'INICIAL'), 0),
                   'EN_AVANCE', NULLIF(count(*) FILTER (WHERE nivel = 'EN_AVANCE'), 0),
                   'AVANZADO', NULLIF(count(*) FILTER (WHERE nivel = 'AVANZADO'), 0),
                   'CONSOLIDADO', NULLIF(count(*) FILTER (WHERE nivel = 'CONSOLIDADO'), 0)
               )) AS niveles
        FROM valores
        GROUP BY id_cohorte, id_unidad_temporal, GROUPING SETS ((), (modalidad))
    ), alertas AS (
        SELECT m.id_cohorte, va.id_unidad_temporal, m.modalidad,
               count(*) FILTER (WHERE va.tipo_alerta = 'INACTIVIDAD') AS inactividad_generada,
               count(*) FILTER (WHERE va.tipo_alerta = 'CRAVING_ELEVADO') AS craving_generado,
               count(*) FILTER (WHERE va.tipo_alerta = 'INACTIVIDAD' AND NOT va.atendida
                   AND va.estado_senal IS DISTINCT FROM 'RESUELTA') AS inactividad_pendiente,
               count(*) FILTER (WHERE va.tipo_alerta = 'CRAVING_ELEVADO' AND NOT va.atendida
                   AND va.estado_senal IS DISTINCT FROM 'RESUELTA') AS craving_pendiente
        FROM miembros m JOIN seguimiento.v_alertas va ON va.id_usuario = m.id_usuario
        GROUP BY GROUPING SETS (
          (m.id_cohorte), (m.id_cohorte, m.modalidad),
          (m.id_cohorte, va.id_unidad_temporal), (m.id_cohorte, va.id_unidad_temporal, m.modalidad)
        )
        HAVING GROUPING(va.id_unidad_temporal) = 1 OR va.id_unidad_temporal IS NOT NULL
    ), claves AS (
        SELECT id_cohorte, NULL::uuid AS id_unidad_temporal, modalidad
        FROM cohortes CROSS JOIN unnest(ARRAY[NULL, 'GRUPAL', 'PERSONALIZADA']::chat.modalidad_enum[]) modalidad
        UNION
        SELECT id_cohorte, id_unidad_temporal, modalidad FROM agregados WHERE id_unidad_temporal IS NOT NULL
    )
    INSERT INTO seguimiento.vista_cohorte (
        id_cohorte, id_unidad_temporal, modalidad, total_participantes, distribucion_niveles, adherencia_promedio,
        alertas_pendientes, alertas_generadas, craving_promedio, id_ultima_unidad_transcurrida, tiene_datos, version_regla,
        parametros_usados, referencia_datos_fuente, timestamp_calculo
    )
    SELECT k.id_cohorte, k.id_unidad_temporal, k.modalidad, COALESCE(a.total, 0), COALESCE(a.niveles, '{}'),
           a.adherencia,
           jsonb_build_object('INACTIVIDAD', COALESCE(l.inactividad_pendiente, 0), 'CRAVING_ELEVADO', COALESCE(l.craving_pendiente, 0)),
           jsonb_build_object('INACTIVIDAD', COALESCE(l.inactividad_generada, 0), 'CRAVING_ELEVADO', COALESCE(l.craving_generado, 0)),
           a.craving, h.id_unidad_temporal,
           COALESCE(a.niveles <> '{}' OR a.adherencia IS NOT NULL OR a.craving IS NOT NULL
             OR l.inactividad_generada > 0 OR l.craving_generado > 0, false),
           seguimiento.fn_regla_vigente('VISTA_COHORTE'), '{}', '{"origen":"INDICADORES_PERSISTIDOS"}', v_ahora
    FROM claves k
    LEFT JOIN agregados a ON a.id_cohorte = k.id_cohorte
      AND a.id_unidad_temporal IS NOT DISTINCT FROM k.id_unidad_temporal AND a.modalidad IS NOT DISTINCT FROM k.modalidad
    LEFT JOIN alertas l ON l.id_cohorte = k.id_cohorte
      AND l.id_unidad_temporal IS NOT DISTINCT FROM k.id_unidad_temporal AND l.modalidad IS NOT DISTINCT FROM k.modalidad
    LEFT JOIN horizonte h ON h.id_cohorte = k.id_cohorte;
    GET DIAGNOSTICS v_total = ROW_COUNT;
    RETURN v_total;
END;
$$;

-- Etapa RF-78 de RF-75. Una publicación exitosa como máximo por día local.
CREATE FUNCTION seguimiento.fn_programar_vista_cohorte()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    v_inicio timestamptz := clock_timestamp();
    v_dia date := (v_inicio AT TIME ZONE 'America/Bogota')::date;
    v_total integer;
BEGIN
    IF NOT pg_try_advisory_xact_lock(78, 1) THEN RETURN 0; END IF;
    IF EXISTS (
      SELECT 1 FROM seguimiento.bitacora_recalculo b
      WHERE b.tipo_proceso = 'PROCESO_PROGRAMADO' AND b.estado = 'EXITOSO' AND b.id_usuario IS NULL
        AND b.fecha_registro >= (v_dia::timestamp AT TIME ZONE 'America/Bogota')
        AND b.indicadores_procesados @> '[{"indicador":"VISTA_COHORTE"}]'::jsonb
    ) THEN RETURN 0; END IF;
    v_total := seguimiento.fn_actualizar_vista_cohorte();
    PERFORM seguimiento.fn_registrar_bitacora('PROCESO_PROGRAMADO', NULL, 'RECALCULO_PROGRAMADO', NULL,
        jsonb_build_array(jsonb_build_object('indicador', 'VISTA_COHORTE', 'snapshots', v_total)), 'EXITOSO',
        (extract(epoch FROM clock_timestamp() - v_inicio) * 1000)::int);
    RETURN v_total;
END;
$$;

REVOKE ALL ON FUNCTION administrativo.fn_participantes_seguimiento(text[], uuid),
  seguimiento.fn_actualizar_vista_cohorte(), seguimiento.fn_programar_vista_cohorte() FROM PUBLIC;

DO $$
DECLARE v_rol text;
BEGIN
    FOREACH v_rol IN ARRAY ARRAY['dev_backend', 'brisa_rw', 'dba'] LOOP
        IF EXISTS (SELECT FROM pg_roles WHERE rolname = v_rol) THEN
            EXECUTE format('GRANT EXECUTE ON FUNCTION administrativo.fn_participantes_seguimiento(text[], uuid), seguimiento.fn_programar_vista_cohorte() TO %I', v_rol);
        END IF;
    END LOOP;
END;
$$;

COMMIT;
