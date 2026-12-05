-- RF-50: cálculo reproducible, lectura fresca y procesamiento atómico del outbox.
ALTER TYPE diario.tipo_evento_auditoria_enum ADD VALUE IF NOT EXISTS 'CALCULO_METRICAS_ACTIVIDAD';

CREATE FUNCTION diario.calcular_metricas_actividad(p_id_usuario uuid, p_fecha_calculo timestamptz)
RETURNS TABLE (
  total_dias_activos integer, racha_activa integer, racha_maxima_historica integer,
  fecha_ultimo_dia_activo date, calculo_completo boolean, entradas_procesadas integer,
  entradas_anteriores_al_programa jsonb
)
LANGUAGE sql STABLE AS $$
  WITH programa AS (
    SELECT max(cu.fecha_inicio_usuario) AS inicio
    FROM cronograma.cronogramas_usuario cu WHERE cu.id_usuario = p_id_usuario
  ), entradas AS (
    SELECT e.id_entrada, e.fecha_local, (p.inicio IS NULL OR e.fecha_hora_registro >= p.inicio) AS valida
    FROM diario.entradas e CROSS JOIN programa p
    WHERE e.id_usuario = p_id_usuario AND e.fecha_hora_registro <= p_fecha_calculo
  ), dias AS (
    SELECT DISTINCT fecha_local AS d FROM entradas WHERE valida
  ), grupos AS (
    SELECT d, d - row_number() OVER (ORDER BY d)::integer AS grupo FROM dias
  ), rachas AS (
    SELECT max(d) AS fin, count(*)::integer AS n FROM grupos GROUP BY grupo
  ), conteo AS (
    SELECT count(*) FILTER (WHERE valida)::integer AS procesadas,
      COALESCE(jsonb_agg(id_entrada ORDER BY id_entrada) FILTER (WHERE NOT valida), '[]'::jsonb) AS excluidas
    FROM entradas
  )
  SELECT COALESCE((SELECT sum(n) FROM rachas), 0)::integer,
    COALESCE((SELECT n FROM rachas WHERE fin = (p_fecha_calculo AT TIME ZONE 'America/Bogota')::date), 0),
    COALESCE((SELECT max(n) FROM rachas), 0), (SELECT max(fin) FROM rachas),
    programa.inicio IS NOT NULL AND conteo.excluidas = '[]'::jsonb, conteo.procesadas, conteo.excluidas
  FROM programa CROSS JOIN conteo;
$$;

CREATE OR REPLACE FUNCTION diario.refrescar_metricas_actividad(p_id_usuario uuid, p_fecha_calculo timestamptz DEFAULT clock_timestamp())
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  v_calculo record;
BEGIN
  PERFORM pg_advisory_xact_lock(50, hashtext(p_id_usuario::text));
  SELECT * INTO STRICT v_calculo FROM diario.calcular_metricas_actividad(p_id_usuario, p_fecha_calculo);

  INSERT INTO diario.metricas_actividad_usuario AS m
    (id_usuario, total_dias_activos, racha_activa, racha_maxima_historica,
     fecha_ultimo_dia_activo, marca_temporal_calculo, calculo_completo)
  VALUES (p_id_usuario, v_calculo.total_dias_activos, v_calculo.racha_activa, v_calculo.racha_maxima_historica,
    v_calculo.fecha_ultimo_dia_activo, p_fecha_calculo, v_calculo.calculo_completo)
  ON CONFLICT (id_usuario) DO UPDATE SET
    total_dias_activos = EXCLUDED.total_dias_activos, racha_activa = EXCLUDED.racha_activa,
    racha_maxima_historica = EXCLUDED.racha_maxima_historica,
    fecha_ultimo_dia_activo = EXCLUDED.fecha_ultimo_dia_activo,
    marca_temporal_calculo = EXCLUDED.marca_temporal_calculo, calculo_completo = EXCLUDED.calculo_completo
  WHERE m.marca_temporal_calculo <= EXCLUDED.marca_temporal_calculo;

  INSERT INTO diario.auditoria_entradas (tipo_evento, id_usuario, detalle)
  VALUES ('CALCULO_METRICAS_ACTIVIDAD', p_id_usuario, jsonb_build_object(
    'fecha_calculo', p_fecha_calculo, 'entradas_procesadas', v_calculo.entradas_procesadas,
    'calculo_completo', v_calculo.calculo_completo, 'entradas_excluidas', v_calculo.entradas_anteriores_al_programa));
END $$;

CREATE OR REPLACE FUNCTION diario.obtener_metricas_actividad(p_id_usuario uuid, p_ahora timestamptz DEFAULT clock_timestamp())
RETURNS TABLE (
  total_dias_activos integer, racha_activa integer, racha_maxima_historica integer, fecha_ultimo_dia_activo date,
  marca_temporal_calculo timestamptz, calculo_completo boolean, version_metricas character varying
) LANGUAGE plpgsql VOLATILE AS $$
DECLARE
  v_marca timestamptz;
BEGIN
  PERFORM pg_advisory_xact_lock(50, hashtext(p_id_usuario::text));
  SELECT m.marca_temporal_calculo INTO v_marca FROM diario.metricas_actividad_usuario m WHERE m.id_usuario = p_id_usuario;
  IF v_marca > p_ahora THEN
    RETURN QUERY SELECT c.total_dias_activos, c.racha_activa, c.racha_maxima_historica, c.fecha_ultimo_dia_activo,
      p_ahora, c.calculo_completo, m.version_metricas
    FROM diario.calcular_metricas_actividad(p_id_usuario, p_ahora) c
    JOIN diario.metricas_actividad_usuario m ON m.id_usuario = p_id_usuario;
    RETURN;
  END IF;

  IF v_marca IS NULL OR (v_marca AT TIME ZONE 'America/Bogota')::date < (p_ahora AT TIME ZONE 'America/Bogota')::date
     OR EXISTS (SELECT 1 FROM diario.entradas e
       WHERE e.id_usuario = p_id_usuario AND e.fecha_hora_registro > v_marca AND e.fecha_hora_registro <= p_ahora)
     OR EXISTS (
       -- Una transacción tardía puede confirmar una entrada con timestamp anterior a v_marca.
       SELECT 1 FROM diario.eventos_entrada o JOIN diario.entradas e USING (id_entrada)
       WHERE o.id_usuario = p_id_usuario AND o.procesado_en IS NULL AND e.fecha_hora_registro <= p_ahora
     ) THEN
    PERFORM diario.refrescar_metricas_actividad(p_id_usuario, p_ahora);
  END IF;

  RETURN QUERY SELECT m.total_dias_activos, m.racha_activa, m.racha_maxima_historica, m.fecha_ultimo_dia_activo,
    m.marca_temporal_calculo, m.calculo_completo, m.version_metricas
  FROM diario.metricas_actividad_usuario m WHERE m.id_usuario = p_id_usuario;
END $$;

CREATE FUNCTION diario.procesar_lote_metricas_actividad(
  p_id_usuario uuid, p_ids bigint[], p_max_intentos integer
)
RETURNS TABLE (procesados integer, fallo boolean) LANGUAGE plpgsql VOLATILE AS $$
DECLARE
  v_ids bigint[];
  v_fecha timestamptz;
BEGIN
  PERFORM pg_advisory_xact_lock(50, hashtext(p_id_usuario::text));
  SELECT array_agg(e.id_evento) INTO v_ids
  FROM (
    SELECT o.id_evento FROM diario.eventos_entrada o WHERE o.id_usuario = p_id_usuario
      AND o.id_evento = ANY(p_ids) AND o.procesado_en IS NULL AND o.intentos < p_max_intentos
    ORDER BY o.id_evento FOR UPDATE SKIP LOCKED
  ) e;
  IF v_ids IS NULL THEN
    RETURN QUERY SELECT 0, false;
    RETURN;
  END IF;

  v_fecha := clock_timestamp();
  BEGIN
    PERFORM diario.refrescar_metricas_actividad(p_id_usuario, v_fecha);
    UPDATE diario.eventos_entrada SET procesado_en = v_fecha, intentos = intentos + 1, ultimo_error = NULL
    WHERE id_evento = ANY(v_ids);
  EXCEPTION WHEN OTHERS THEN
    -- El subbloque revierte cualquier modificación de métricas antes de confirmar el fallo en el outbox.
    UPDATE diario.eventos_entrada SET intentos = intentos + 1, ultimo_error = 'RF50_SQL_' || SQLSTATE
    WHERE id_evento = ANY(v_ids);
    RETURN QUERY SELECT 0, true;
    RETURN;
  END;

  RETURN QUERY SELECT cardinality(v_ids), false;
END $$;

CREATE INDEX ix_eventos_entrada_rf50_usuario_pendiente
  ON diario.eventos_entrada (id_usuario, id_evento) WHERE procesado_en IS NULL;

REVOKE ALL ON FUNCTION diario.calcular_metricas_actividad(uuid, timestamptz),
  diario.procesar_lote_metricas_actividad(uuid, bigint[], integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION diario.calcular_metricas_actividad(uuid, timestamptz),
  diario.procesar_lote_metricas_actividad(uuid, bigint[], integer) TO dev_backend, dba;
