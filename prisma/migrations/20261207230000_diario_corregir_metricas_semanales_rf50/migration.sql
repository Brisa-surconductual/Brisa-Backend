-- RF-50 requiere unidades inicializadas para completar el cálculo.
CREATE OR REPLACE FUNCTION diario.calcular_metricas_actividad(p_id_usuario uuid, p_fecha_calculo timestamptz)
RETURNS TABLE (
  total_dias_activos integer, racha_activa integer, racha_maxima_historica integer,
  fecha_ultimo_dia_activo date, calculo_completo boolean, entradas_procesadas integer,
  entradas_anteriores_al_programa jsonb
)
LANGUAGE sql STABLE AS $$
  WITH programa AS (
    SELECT COALESCE(cu.fecha_inicio_programa, cu.fecha_inicio_usuario) AS inicio,
      EXISTS (SELECT 1 FROM cronograma.unidades_temporales ut WHERE ut.id_cronograma = cu.id_cronograma) AS inicializado
    FROM (SELECT p_id_usuario AS id_usuario) titular
    LEFT JOIN cronograma.cronogramas_usuario cu USING (id_usuario)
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
    programa.inicializado AND conteo.excluidas = '[]'::jsonb, conteo.procesadas, conteo.excluidas
  FROM programa CROSS JOIN conteo;
$$;

-- El mismo bloqueo protege ambos cálculos frente a recálculos atrasados.
CREATE OR REPLACE FUNCTION diario.recalcular_metricas(
  p_id_usuario uuid, p_unidades jsonb DEFAULT NULL, p_fecha_calculo timestamptz DEFAULT clock_timestamp()
) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  v_tiene_unidades boolean := p_unidades IS NOT NULL AND p_unidades <> '[]'::jsonb;
BEGIN
  PERFORM pg_advisory_xact_lock(50, hashtext(p_id_usuario::text));

  IF EXISTS (
    SELECT 1 FROM diario.metricas_actividad_usuario m
    WHERE m.id_usuario = p_id_usuario AND m.marca_temporal_calculo > p_fecha_calculo
  ) THEN
    RETURN;
  END IF;

  -- Una asignación todavía puede estar sin unidades. Si ya existen, omitirlas es un error.
  IF NOT v_tiene_unidades AND EXISTS (SELECT 1 FROM cronograma.fn_unidades_efectivas_usuario(p_id_usuario)) THEN
    RAISE EXCEPTION USING ERRCODE = 'DR010', MESSAGE = 'Faltan las unidades efectivas del estudiante';
  END IF;

  PERFORM diario.refrescar_metricas_actividad(p_id_usuario, p_fecha_calculo);
  IF v_tiene_unidades THEN
    PERFORM diario.refrescar_metricas_semanales(p_id_usuario, p_unidades, p_fecha_calculo);
  ELSE
    DELETE FROM diario.metricas_actividad_semanal WHERE id_usuario = p_id_usuario;
  END IF;
END $$;
