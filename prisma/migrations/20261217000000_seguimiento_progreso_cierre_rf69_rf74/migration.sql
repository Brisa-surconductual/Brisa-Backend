-- HU «Progreso al cerrar la unidad» (RF-69, RF-70, RF-72, RF-74, con RF-67, RF-75,
-- RF-78, RF-132, RF-142 y RF-128). Las seis tablas ya existen; este cambio solo
-- agrega lo que faltaba para que el cierre las llene y se pueda leer.
BEGIN;

-- -----------------------------------------------------------------------------
-- 1. RF-72: descripción de cada logro para la pantalla «Mis logros»
-- -----------------------------------------------------------------------------
-- El catálogo solo admite cambiar `activo`; se suspende el trigger solo para
-- cargar la descripción de las seis filas sembradas.
ALTER TABLE seguimiento.catalogo_logros ADD COLUMN descripcion text;
ALTER TABLE seguimiento.catalogo_logros DISABLE TRIGGER trg_catalogo_logros_activo;
UPDATE seguimiento.catalogo_logros SET descripcion = CASE codigo_logro
    WHEN 'LOG-01' THEN 'Pasaste siete días seguidos sin vapear.'
    WHEN 'LOG-02' THEN 'Tu consumo en la unidad fue menor que el que reportaste al empezar.'
    WHEN 'LOG-03' THEN 'Completaste al menos el 80 % de las sesiones de la unidad.'
    WHEN 'LOG-04' THEN 'Escribiste en tu diario al menos tres días de la unidad.'
    WHEN 'LOG-05' THEN 'Tu progreso de la unidad llegó al nivel más alto.'
    WHEN 'LOG-06' THEN 'Tuviste menos momentos de deseo intenso de vapear que en la unidad anterior.'
END;
ALTER TABLE seguimiento.catalogo_logros ENABLE TRIGGER trg_catalogo_logros_activo;
ALTER TABLE seguimiento.catalogo_logros
    ALTER COLUMN descripcion SET NOT NULL,
    ADD CONSTRAINT ck_catalogo_logros_descripcion CHECK (btrim(descripcion) <> '');
COMMENT ON COLUMN seguimiento.catalogo_logros.descripcion IS 'RF-72: texto que ve el estudiante en «Mis logros» (provisional, pendiente de psicología).';

-- -----------------------------------------------------------------------------
-- 2. RF-69: observación del cálculo y marca de unidad sin participación
-- -----------------------------------------------------------------------------
ALTER TABLE seguimiento.puntajes_progreso ADD COLUMN observacion_calculo varchar(500);
COMMENT ON COLUMN seguimiento.puntajes_progreso.observacion_calculo IS
    'RF-69: dimensiones excluidas, ajuste de pesos o UNIDAD_SIN_PARTICIPACION.';

-- Psicología (2026-12-15): la adherencia de una unidad sin actividad queda
-- definitiva en 0.0 y el cierre deja constancia de que no participó.
ALTER TABLE seguimiento.cierres_unidad ADD COLUMN sin_participacion boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN seguimiento.cierres_unidad.sin_participacion IS
    'RF-69/RF-75: la unidad no tuvo ninguna interacción de chat ni de diario. Inmutable con el cierre.';

DROP FUNCTION seguimiento.fn_registrar_cierre_unidad(uuid, uuid, integer, uuid, timestamptz);
CREATE FUNCTION seguimiento.fn_registrar_cierre_unidad(
    p_id_usuario uuid,
    p_id_unidad_temporal uuid,
    p_racha_al_cierre integer,
    p_id_ejecucion uuid DEFAULT NULL,
    p_fecha_cierre timestamptz DEFAULT now(),
    p_sin_participacion boolean DEFAULT false
) RETURNS boolean
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
    v_n integer;
BEGIN
    INSERT INTO seguimiento.cierres_unidad (
        id_usuario, id_unidad_temporal, orden_unidad, fecha_cierre, racha_al_cierre, id_ejecucion, sin_participacion)
    SELECT p_id_usuario, ut.id_unidad_temporal, ut.orden_unidad, p_fecha_cierre, COALESCE(p_racha_al_cierre, 0),
           p_id_ejecucion, COALESCE(p_sin_participacion, false)
    FROM cronograma.unidades_temporales ut WHERE ut.id_unidad_temporal = p_id_unidad_temporal
    ON CONFLICT (id_usuario, id_unidad_temporal) DO NOTHING;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n = 0 AND NOT EXISTS (SELECT 1 FROM cronograma.unidades_temporales WHERE id_unidad_temporal = p_id_unidad_temporal) THEN
        RAISE EXCEPTION 'UNIDAD_NO_ENCONTRADA' USING ERRCODE = 'SG404';
    END IF;
    RETURN v_n = 1;
END;
$$;

-- -----------------------------------------------------------------------------
-- 3. RF-74: plantillas provisionales, también para NO_CLASIFICABLE
-- -----------------------------------------------------------------------------
-- Un cierre sin puntaje también recibe un mensaje coherente (RF-74 v1.2).
ALTER TABLE seguimiento.plantillas_retroalimentacion
    DROP CONSTRAINT ck_plantillas_retroalimentacion_nivel,
    ADD COLUMN provisional boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN seguimiento.plantillas_retroalimentacion.provisional IS
    'RF-74: texto provisional a la espera de la redacción del equipo de psicología.';

INSERT INTO seguimiento.plantillas_retroalimentacion (nivel, version, texto, provisional) VALUES
    ('INICIAL', 1, 'Estás al comienzo de tu proceso y cada paso cuenta. En la próxima unidad puedes seguir a tu ritmo; aquí estamos para acompañarte.', true),
    ('EN_AVANCE', 1, 'Vas avanzando en tu proceso. Lo que hiciste en esta unidad se nota; sigue con el mismo ritmo.', true),
    ('AVANZADO', 1, 'Tu avance en esta unidad es sólido. Reconoce el esfuerzo que has puesto y sigue adelante.', true),
    ('CONSOLIDADO', 1, 'Tuviste una muy buena unidad. Lo que has construido hasta ahora es valioso; sigue cuidándolo.', true),
    ('NO_CLASIFICABLE', 1, 'En esta unidad no hubo datos suficientes para medir tu progreso. Puedes retomar tu proceso en la siguiente unidad cuando quieras.', true);

-- -----------------------------------------------------------------------------
-- 4. RF-80: versiones vigentes de las reglas que cambian
-- -----------------------------------------------------------------------------
UPDATE seguimiento.reglas_calculo SET vigente = false
 WHERE version_regla IN ('RF-69_v2.0', 'RF-70_v1.2', 'RF-72_v1.2', 'RF-74_v1.1');
INSERT INTO seguimiento.reglas_calculo (version_regla, indicador) VALUES
    ('RF-69_v2.1', 'PUNTAJE_PROGRESO'),
    ('RF-70_v1.3', 'NIVEL_PROGRESO'),
    ('RF-72_v1.3', 'LOGROS'),
    ('RF-74_v1.2', 'RETROALIMENTACION');

-- -----------------------------------------------------------------------------
-- 5. RF-71 / RF-73 / RF-77: causa y marca de participación en el historial
-- -----------------------------------------------------------------------------
CREATE OR REPLACE VIEW seguimiento.v_historial_progreso WITH (security_invoker = true) AS
SELECT c.id_usuario, c.id_unidad_temporal, c.orden_unidad, ut.nombre_unidad, c.fecha_cierre,
       p.puntaje, n.nivel, t.tendencia AS tendencia_consumo, a.indice AS adherencia_global,
       cu.promedio AS craving_promedio, c.racha_al_cierre,
       COALESCE((
           SELECT jsonb_agg(jsonb_build_object('id_alerta', va.id_alerta, 'tipo', va.tipo_alerta, 'fecha', va.fecha_alerta)
                            ORDER BY va.fecha_alerta)
           FROM seguimiento.v_alertas va
           WHERE va.id_usuario = c.id_usuario AND va.id_unidad_temporal = c.id_unidad_temporal
       ), '[]'::jsonb) AS alertas,
       COALESCE(n.causa, p.causa) AS causa_nivel,
       c.sin_participacion
FROM seguimiento.cierres_unidad c
JOIN cronograma.unidades_temporales ut ON ut.id_unidad_temporal = c.id_unidad_temporal
LEFT JOIN seguimiento.puntajes_progreso p ON p.id_usuario = c.id_usuario AND p.id_unidad_temporal = c.id_unidad_temporal
LEFT JOIN seguimiento.niveles_progreso n ON n.id_usuario = c.id_usuario AND n.id_unidad_temporal = c.id_unidad_temporal
LEFT JOIN seguimiento.tendencias_consumo t ON t.id_usuario = c.id_usuario AND t.id_unidad_temporal = c.id_unidad_temporal AND t.tipo_valor = 'DEFINITIVO'
LEFT JOIN seguimiento.adherencia_global a ON a.id_usuario = c.id_usuario AND a.id_unidad_temporal = c.id_unidad_temporal AND a.tipo_valor = 'DEFINITIVO'
LEFT JOIN seguimiento.craving_unidad cu ON cu.id_usuario = c.id_usuario AND cu.id_unidad_temporal = c.id_unidad_temporal;

-- -----------------------------------------------------------------------------
-- 6. RF-75: unidades cerradas cuya cadena RF-69 → RF-74 quedó incompleta
-- -----------------------------------------------------------------------------
-- El cierre es único e inmutable, así que una falla posterior (logros o mensaje)
-- no vuelve a aparecer en `fn_unidades_pendientes_cierre`. Esta función las
-- lista para reintentarlas en el siguiente ciclo. Sin plantilla vigente no hay
-- nada que reintentar: la ausencia se registra en el log de la aplicación.
CREATE FUNCTION seguimiento.fn_unidades_cierre_incompleto(p_id_usuario uuid)
RETURNS TABLE (r_id_unidad_temporal uuid, r_orden_unidad integer)
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
    SELECT c.id_unidad_temporal, c.orden_unidad
    FROM seguimiento.cierres_unidad c
    WHERE c.id_usuario = p_id_usuario
      AND (
        NOT EXISTS (
            SELECT 1 FROM seguimiento.niveles_progreso n
            WHERE n.id_usuario = c.id_usuario AND n.id_unidad_temporal = c.id_unidad_temporal)
        OR (
            NOT EXISTS (
                SELECT 1 FROM seguimiento.retroalimentaciones r
                WHERE r.id_usuario = c.id_usuario AND r.id_unidad_temporal = c.id_unidad_temporal)
            AND EXISTS (
                SELECT 1 FROM seguimiento.niveles_progreso n
                JOIN seguimiento.plantillas_retroalimentacion p ON p.nivel = n.nivel AND p.vigente
                WHERE n.id_usuario = c.id_usuario AND n.id_unidad_temporal = c.id_unidad_temporal)
        )
      )
    ORDER BY c.orden_unidad
$$;

-- -----------------------------------------------------------------------------
-- 7. RF-78 / RF-132: los no participantes no se cuentan como INICIAL
-- -----------------------------------------------------------------------------
ALTER TABLE seguimiento.vista_cohorte
    ADD COLUMN total_sin_participacion integer NOT NULL DEFAULT 0,
    ADD CONSTRAINT ck_vista_cohorte_sin_participacion CHECK (total_sin_participacion >= 0);
COMMENT ON COLUMN seguimiento.vista_cohorte.total_sin_participacion IS
    'RF-78: participantes cuya unidad considerada no tuvo participación; no se cuentan en distribucion_niveles.';

-- fn_actualizar_vista_cohorte(uuid) de 20261215040000, con los participantes sin
-- participación fuera de los niveles y contados aparte.
CREATE OR REPLACE FUNCTION seguimiento.fn_actualizar_vista_cohorte(p_id_cohorte uuid DEFAULT NULL) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    v_total integer;
    v_ahora timestamptz := statement_timestamp();
BEGIN
    PERFORM pg_advisory_xact_lock(78, 1);

    DELETE FROM seguimiento.vista_cohorte v USING administrativo.cohortes c
    WHERE c.id_cohorte = v.id_cohorte AND (c.estado = 'ACTIVA' OR c.fecha_eliminacion IS NOT NULL)
      AND (p_id_cohorte IS NULL OR c.id_cohorte = p_id_cohorte);

    WITH cohortes AS MATERIALIZED (
        SELECT c.id_cohorte, c.id_cronograma
        FROM administrativo.cohortes c
        JOIN cronograma.cronogramas cr USING (id_cronograma)
        WHERE c.estado = 'ACTIVA' AND c.fecha_eliminacion IS NULL AND cr.estado = 'ACTIVO'
          AND (p_id_cohorte IS NULL OR c.id_cohorte = p_id_cohorte)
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
               n.nivel, COALESCE(n.sin_participacion, false) AS sin_participacion, a.indice, NULL::numeric AS craving
        FROM miembros m
        LEFT JOIN LATERAL (
            SELECT np.nivel, cu.sin_participacion FROM seguimiento.niveles_progreso np
            LEFT JOIN seguimiento.cierres_unidad cu ON cu.id_usuario = np.id_usuario
              AND cu.id_unidad_temporal = np.id_unidad_temporal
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
        SELECT u.id_cohorte, u.id_unidad_temporal, u.id_usuario, u.modalidad, n.nivel,
               COALESCE(cu.sin_participacion, false), a.indice, c.promedio
        FROM unidades_cerradas u
        LEFT JOIN seguimiento.niveles_progreso n USING (id_usuario, id_unidad_temporal)
        LEFT JOIN seguimiento.cierres_unidad cu ON cu.id_usuario = u.id_usuario
          AND cu.id_unidad_temporal = u.id_unidad_temporal
        LEFT JOIN seguimiento.adherencia_global a ON a.id_usuario = u.id_usuario
          AND a.id_unidad_temporal = u.id_unidad_temporal AND a.tipo_valor = 'DEFINITIVO'
        LEFT JOIN seguimiento.craving_unidad c ON c.id_usuario = u.id_usuario AND c.id_unidad_temporal = u.id_unidad_temporal
    ), agregados AS (
        SELECT id_cohorte, id_unidad_temporal, modalidad, count(*)::int AS total,
               round(avg(indice), 1) AS adherencia, round(avg(craving), 2) AS craving,
               (count(*) FILTER (WHERE sin_participacion))::int AS sin_participacion,
               jsonb_strip_nulls(jsonb_build_object(
                   'INICIAL', NULLIF(count(*) FILTER (WHERE nivel = 'INICIAL' AND NOT sin_participacion), 0),
                   'EN_AVANCE', NULLIF(count(*) FILTER (WHERE nivel = 'EN_AVANCE' AND NOT sin_participacion), 0),
                   'AVANZADO', NULLIF(count(*) FILTER (WHERE nivel = 'AVANZADO' AND NOT sin_participacion), 0),
                   'CONSOLIDADO', NULLIF(count(*) FILTER (WHERE nivel = 'CONSOLIDADO' AND NOT sin_participacion), 0)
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
        parametros_usados, referencia_datos_fuente, timestamp_calculo, total_sin_participacion
    )
    SELECT k.id_cohorte, k.id_unidad_temporal, k.modalidad, COALESCE(a.total, 0), COALESCE(a.niveles, '{}'),
           a.adherencia,
           jsonb_build_object('INACTIVIDAD', COALESCE(l.inactividad_pendiente, 0), 'CRAVING_ELEVADO', COALESCE(l.craving_pendiente, 0)),
           jsonb_build_object('INACTIVIDAD', COALESCE(l.inactividad_generada, 0), 'CRAVING_ELEVADO', COALESCE(l.craving_generado, 0)),
           a.craving, h.id_unidad_temporal,
           COALESCE(a.niveles <> '{}' OR a.sin_participacion > 0 OR a.adherencia IS NOT NULL OR a.craving IS NOT NULL
             OR l.inactividad_generada > 0 OR l.craving_generado > 0, false),
           seguimiento.fn_regla_vigente('VISTA_COHORTE'), '{}', '{"origen":"INDICADORES_PERSISTIDOS"}', v_ahora,
           COALESCE(a.sin_participacion, 0)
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

-- -----------------------------------------------------------------------------
-- 8. Permisos de las funciones nuevas o reemplazadas
-- -----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION
    seguimiento.fn_registrar_cierre_unidad(uuid, uuid, integer, uuid, timestamptz, boolean),
    seguimiento.fn_unidades_cierre_incompleto(uuid)
  FROM PUBLIC;

DO $$
DECLARE
    v_rol text;
BEGIN
    FOREACH v_rol IN ARRAY ARRAY['dev_backend', 'brisa_rw', 'dba', 'brisa_app'] LOOP
        IF EXISTS (SELECT FROM pg_roles WHERE rolname = v_rol) THEN
            EXECUTE format($g$GRANT EXECUTE ON FUNCTION
                seguimiento.fn_registrar_cierre_unidad(uuid, uuid, integer, uuid, timestamptz, boolean),
                seguimiento.fn_unidades_cierre_incompleto(uuid) TO %I$g$, v_rol);
        END IF;
    END LOOP;
END;
$$;

COMMIT;
