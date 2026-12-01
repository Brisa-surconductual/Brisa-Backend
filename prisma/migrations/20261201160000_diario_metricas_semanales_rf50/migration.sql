-- RF-22/RF-50: M-4 proyecta los límites y M-2 almacena métricas por día civil.
CREATE FUNCTION cronograma.fn_pausas_efectivas_usuario(p_id_usuario uuid)
RETURNS TABLE (inicio timestamptz, fin timestamptz)
LANGUAGE sql STABLE AS $$
  SELECT greatest(p.fecha_inicio_pausa, a.fecha_inicio_usuario), p.fecha_fin_pausa
  FROM cronograma.cronogramas_usuario a
  JOIN cronograma.pausas_administrativas p USING (id_cronograma_usuario)
  WHERE a.id_usuario = p_id_usuario AND p.estado_pausa <> 'ANULADA'
    AND p.fecha_fin_pausa > a.fecha_inicio_usuario;
$$;

CREATE FUNCTION cronograma.fn_proyectar_limite_unidad(
  p_id_usuario uuid, p_nominal timestamptz, p_es_inicio boolean
) RETURNS timestamptz LANGUAGE plpgsql STABLE AS $$
DECLARE
  v_limite timestamptz := p_nominal;
  v_pausa record;
BEGIN
  FOR v_pausa IN SELECT * FROM cronograma.fn_pausas_efectivas_usuario(p_id_usuario) ORDER BY inicio, fin LOOP
    EXIT WHEN v_pausa.inicio > v_limite OR (v_pausa.inicio = v_limite AND NOT p_es_inicio);
    v_limite := v_limite + (v_pausa.fin - v_pausa.inicio);
  END LOOP;
  RETURN v_limite;
END $$;

CREATE FUNCTION cronograma.fn_unidades_efectivas_usuario(p_id_usuario uuid)
RETURNS TABLE (
  id_unidad_temporal uuid, fecha_inicio_efectiva date, fecha_fin_efectiva date,
  inicio_instante timestamptz, fin_instante timestamptz
) LANGUAGE sql STABLE AS $$
  WITH plantilla AS (
    SELECT u.id_unidad_temporal, u.fecha_inicio, u.fecha_fin, a.fecha_inicio_usuario,
      min(u.fecha_inicio) OVER () AS origen
    FROM cronograma.cronogramas_usuario a
    JOIN cronograma.unidades_temporales u USING (id_cronograma)
    WHERE a.id_usuario = p_id_usuario
  ), proyectadas AS MATERIALIZED (
    SELECT id_unidad_temporal,
      cronograma.fn_proyectar_limite_unidad(
        p_id_usuario, fecha_inicio_usuario + (fecha_inicio - origen) * interval '24 hours', true
      ) AS ini,
      cronograma.fn_proyectar_limite_unidad(
        p_id_usuario, fecha_inicio_usuario + (fecha_fin - origen) * interval '24 hours', false
      ) AS fin
    FROM plantilla
  ), dias AS (
    SELECT *,
      (ini AT TIME ZONE 'America/Bogota')::date AS dia_inicio,
      ((fin - interval '1 microsecond') AT TIME ZONE 'America/Bogota')::date AS dia_fin,
      lead((ini AT TIME ZONE 'America/Bogota')::date) OVER (ORDER BY ini, id_unidad_temporal) AS siguiente
    FROM proyectadas
  )
  -- Si la frontera cae a mitad de día, la fecha civil se asigna a la unidad nueva.
  SELECT id_unidad_temporal, dia_inicio, least(dia_fin, siguiente - 1), ini, fin
  FROM dias ORDER BY ini, id_unidad_temporal;
$$;

CREATE OR REPLACE FUNCTION diario.refrescar_metricas_semanales(
  p_id_usuario uuid, p_unidades jsonb, p_fecha_calculo timestamptz DEFAULT clock_timestamp()
) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE
  v_hoy date := (p_fecha_calculo AT TIME ZONE 'America/Bogota')::date;
  v_min integer := diario.parametro_entero('frecuencia_minima_semanal');
  v_opt integer := diario.parametro_entero('frecuencia_optima_semanal');
  v_inicio timestamptz;
  v_fin timestamptz;
  v_n integer;
BEGIN
  PERFORM pg_advisory_xact_lock(50, hashtext(p_id_usuario::text));
  IF p_unidades IS NULL OR jsonb_typeof(p_unidades) <> 'array' THEN
    RAISE EXCEPTION USING ERRCODE = 'DR010', MESSAGE = 'Las unidades efectivas deben ser un arreglo';
  END IF;

  CREATE TEMP TABLE IF NOT EXISTS rf50_unidades (
    id uuid, ini date, fin date, inicio_instante timestamptz
  ) ON COMMIT DROP;
  TRUNCATE pg_temp.rf50_unidades;
  BEGIN
    INSERT INTO pg_temp.rf50_unidades (id, ini, fin)
    SELECT (e ->> 'id_unidad_temporal')::uuid, (e ->> 'fecha_inicio_efectiva')::date,
      (e ->> 'fecha_fin_efectiva')::date
    FROM jsonb_array_elements(p_unidades) e;
  EXCEPTION WHEN invalid_text_representation OR invalid_datetime_format OR datetime_field_overflow THEN
    RAISE EXCEPTION USING ERRCODE = 'DR010', MESSAGE = 'Formato de unidad efectiva inválido';
  END;

  IF EXISTS (SELECT 1 FROM pg_temp.rf50_unidades WHERE id IS NULL OR ini IS NULL OR fin IS NULL OR fin < ini)
     OR (SELECT count(*) FROM pg_temp.rf50_unidades) <> (SELECT count(DISTINCT id) FROM pg_temp.rf50_unidades)
     OR EXISTS (SELECT 1 FROM pg_temp.rf50_unidades a JOIN pg_temp.rf50_unidades b
               ON a.id <> b.id AND a.ini <= b.fin AND b.ini <= a.fin) THEN
    RAISE EXCEPTION USING ERRCODE = 'DR010', MESSAGE = 'Unidades invertidas, incompletas, repetidas o solapadas';
  END IF;

  WITH proyeccion AS MATERIALIZED (
    SELECT * FROM cronograma.fn_unidades_efectivas_usuario(p_id_usuario)
  ), validas AS (
    UPDATE pg_temp.rf50_unidades u SET inicio_instante = p.inicio_instante
    FROM proyeccion p WHERE u.id = p.id_unidad_temporal AND u.ini = p.fecha_inicio_efectiva AND u.fin = p.fecha_fin_efectiva
    RETURNING u.id
  )
  SELECT min(inicio_instante), max(fin_instante) INTO v_inicio, v_fin
  FROM proyeccion
  HAVING count(*) = (SELECT count(*) FROM validas) AND count(*) = (SELECT count(*) FROM pg_temp.rf50_unidades);
  IF NOT FOUND OR v_inicio IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'DR010', MESSAGE = 'Las unidades efectivas no coinciden con el cronograma del estudiante';
  END IF;

  DELETE FROM diario.metricas_actividad_semanal s
  WHERE s.id_usuario = p_id_usuario
    AND NOT EXISTS (SELECT 1 FROM pg_temp.rf50_unidades u
      WHERE u.id = s.id_unidad_temporal AND u.inicio_instante <= p_fecha_calculo);

  WITH pausas AS MATERIALIZED (
    SELECT * FROM cronograma.fn_pausas_efectivas_usuario(p_id_usuario)
  )
  INSERT INTO diario.metricas_actividad_semanal AS s
    (id_usuario, id_unidad_temporal, fecha_inicio_efectiva, fecha_fin_efectiva, frecuencia_uso_semanal,
     porcentaje_cumplimiento_minimo, porcentaje_cumplimiento_optimo, marca_temporal_calculo)
  SELECT p_id_usuario, u.id, u.ini, u.fin, f.n,
    round(least(f.n::numeric / v_min, 1) * 100, 1),
    round(least(f.n::numeric / v_opt, 1) * 100, 1), p_fecha_calculo
  FROM pg_temp.rf50_unidades u
  CROSS JOIN LATERAL (
    SELECT count(DISTINCT e.fecha_local)::smallint AS n
    FROM diario.entradas e
    WHERE e.id_usuario = p_id_usuario AND e.fecha_local BETWEEN u.ini AND least(u.fin, v_hoy)
      AND e.fecha_hora_registro >= v_inicio AND e.fecha_hora_registro < v_fin
      AND e.fecha_hora_registro <= p_fecha_calculo
      AND NOT EXISTS (SELECT 1 FROM pausas p
        WHERE e.fecha_hora_registro >= p.inicio AND e.fecha_hora_registro < p.fin)
  ) f
  WHERE u.inicio_instante <= p_fecha_calculo
  ON CONFLICT (id_usuario, id_unidad_temporal) DO UPDATE SET
    fecha_inicio_efectiva = EXCLUDED.fecha_inicio_efectiva,
    fecha_fin_efectiva = EXCLUDED.fecha_fin_efectiva,
    frecuencia_uso_semanal = EXCLUDED.frecuencia_uso_semanal,
    porcentaje_cumplimiento_minimo = EXCLUDED.porcentaje_cumplimiento_minimo,
    porcentaje_cumplimiento_optimo = EXCLUDED.porcentaje_cumplimiento_optimo,
    marca_temporal_calculo = EXCLUDED.marca_temporal_calculo
  WHERE (s.fecha_inicio_efectiva, s.fecha_fin_efectiva, s.frecuencia_uso_semanal,
         s.porcentaje_cumplimiento_minimo, s.porcentaje_cumplimiento_optimo)
    IS DISTINCT FROM (EXCLUDED.fecha_inicio_efectiva, EXCLUDED.fecha_fin_efectiva, EXCLUDED.frecuencia_uso_semanal,
                      EXCLUDED.porcentaje_cumplimiento_minimo, EXCLUDED.porcentaje_cumplimiento_optimo);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END $$;

CREATE OR REPLACE FUNCTION diario.recalcular_metricas(
  p_id_usuario uuid, p_unidades jsonb DEFAULT NULL, p_fecha_calculo timestamptz DEFAULT clock_timestamp()
) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM diario.refrescar_metricas_actividad(p_id_usuario, p_fecha_calculo);
  IF p_unidades IS NOT NULL THEN
    PERFORM diario.refrescar_metricas_semanales(p_id_usuario, p_unidades, p_fecha_calculo);
  ELSE
    IF EXISTS (SELECT 1 FROM cronograma.fn_unidades_efectivas_usuario(p_id_usuario)) THEN
      RAISE EXCEPTION USING ERRCODE = 'DR010', MESSAGE = 'Faltan las unidades efectivas del estudiante';
    END IF;
    DELETE FROM diario.metricas_actividad_semanal WHERE id_usuario = p_id_usuario;
  END IF;
END $$;

CREATE FUNCTION diario.procesar_lote_metricas_actividad(
  p_id_usuario uuid, p_ids bigint[], p_max_intentos integer, p_unidades jsonb
) RETURNS TABLE (procesados integer, fallo boolean, codigo_error text) LANGUAGE plpgsql VOLATILE AS $$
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
    RETURN QUERY SELECT 0, false, NULL::text;
    RETURN;
  END IF;
  v_fecha := clock_timestamp();
  BEGIN
    PERFORM diario.recalcular_metricas(p_id_usuario, p_unidades, v_fecha);
    UPDATE diario.eventos_entrada SET procesado_en = v_fecha, intentos = intentos + 1, ultimo_error = NULL
    WHERE id_evento = ANY(v_ids);
  EXCEPTION WHEN OTHERS THEN
    UPDATE diario.eventos_entrada SET intentos = intentos + 1, ultimo_error = 'RF50_SQL_' || SQLSTATE
    WHERE id_evento = ANY(v_ids);
    RETURN QUERY SELECT 0, true, SQLSTATE::text;
    RETURN;
  END;
  RETURN QUERY SELECT cardinality(v_ids), false, NULL::text;
END $$;

REVOKE ALL ON FUNCTION cronograma.fn_pausas_efectivas_usuario(uuid),
  cronograma.fn_proyectar_limite_unidad(uuid, timestamptz, boolean),
  cronograma.fn_unidades_efectivas_usuario(uuid),
  diario.procesar_lote_metricas_actividad(uuid, bigint[], integer, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cronograma.fn_pausas_efectivas_usuario(uuid),
  cronograma.fn_proyectar_limite_unidad(uuid, timestamptz, boolean),
  cronograma.fn_unidades_efectivas_usuario(uuid),
  diario.procesar_lote_metricas_actividad(uuid, bigint[], integer, jsonb) TO dev_backend, dba;

-- Lecturas mínimas para que el cálculo funcione con el rol de backend.
GRANT SELECT (id_cronograma_usuario, id_usuario, id_cronograma, fecha_inicio_usuario)
  ON cronograma.cronogramas_usuario TO dev_backend, dba;
GRANT SELECT (id_unidad_temporal, id_cronograma, fecha_inicio, fecha_fin)
  ON cronograma.unidades_temporales TO dev_backend, dba;
GRANT SELECT (id_cronograma_usuario, fecha_inicio_pausa, fecha_fin_pausa, estado_pausa)
  ON cronograma.pausas_administrativas TO dev_backend, dba;
