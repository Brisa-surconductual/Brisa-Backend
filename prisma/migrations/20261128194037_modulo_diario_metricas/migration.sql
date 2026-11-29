-- =============================================================================
-- BRISA · diario · migración 0004 · métricas semanales (RF-50) + racha literal de RF-50
-- Requiere 0001..0003. Decisiones aplicadas (2026-11-28):
--   a. Entradas durante una pausa administrativa: cuentan para días activos y rachas, no para ninguna semana.
--   b. % de cumplimiento óptimo: sobre 7 días (parámetro), tope 100.
--   c. CHECK: frecuencia <= días de la unidad.
--   d. Programa finalizado: las semanales se congelan en la última unidad; los días activos siguen sumando.
-- Fuente de las unidades: el backend obtiene del puerto de M-4 (RF-22) las fechas EFECTIVAS de cada unidad
-- del usuario (ya desplazadas por pausas) y las pasa como jsonb. Así el cálculo es reproducible (RF-80)
-- y diario no depende de la lógica interna de cronograma.
-- =============================================================================
BEGIN;

-- ----------------------------------------------------------------------------- PARÁMETROS (RF-50: configurables)
INSERT INTO diario.parametros (clave, valor_entero, descripcion) VALUES
  ('frecuencia_minima_semanal', 1, 'RF-50: días con entrada por semana para cumplir el mínimo'),
  ('frecuencia_optima_semanal', 7, 'RF-50: días con entrada por semana para el óptimo (una entrada diaria)')
ON CONFLICT (clave) DO NOTHING;

-- ----------------------------------------------------------------------------- TABLA SEMANAL
-- La tabla nunca se ha llenado (HU-05b estaba bloqueada), por eso se agregan columnas NOT NULL sin default.
ALTER TABLE diario.metricas_actividad_semanal
  ADD COLUMN fecha_inicio_efectiva date NOT NULL,
  ADD COLUMN fecha_fin_efectiva date NOT NULL,
  ADD COLUMN dias_unidad smallint GENERATED ALWAYS AS ((fecha_fin_efectiva - fecha_inicio_efectiva + 1)::smallint) STORED;
ALTER TABLE diario.metricas_actividad_semanal
  DROP CONSTRAINT metricas_actividad_semanal_frecuencia_uso_semanal_check,
  ADD CONSTRAINT ck_semanal_rango_fechas CHECK (fecha_fin_efectiva >= fecha_inicio_efectiva),
  ADD CONSTRAINT ck_semanal_frecuencia CHECK (frecuencia_uso_semanal >= 0 AND frecuencia_uso_semanal <= dias_unidad);
ALTER TABLE diario.metricas_actividad_semanal
  ALTER COLUMN porcentaje_cumplimiento_minimo SET NOT NULL,
  ALTER COLUMN porcentaje_cumplimiento_optimo SET NOT NULL;

-- ----------------------------------------------------------------------------- RACHA LITERAL DE RF-50
-- RF-50: "Si el día actual no tiene ninguna entrada registrada, la racha activa es cero".
-- Cambio respecto a 0001 (que contaba hasta ayer). Si psicología aprueba cambiar el RF, revertir
-- `fin >= v_hoy` a `fin >= v_hoy - 1`.
-- calculo_completo (RF-50): falso si el usuario no tiene cronograma asignado.
CREATE OR REPLACE FUNCTION diario.refrescar_metricas_actividad(p_id_usuario uuid, p_fecha_calculo timestamp with time zone DEFAULT clock_timestamp())
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  v_hoy date := (p_fecha_calculo AT TIME ZONE 'America/Bogota')::date;
  v_total integer; v_activa integer; v_max integer; v_ultimo date;
  v_completo boolean := EXISTS (SELECT 1 FROM cronograma.cronogramas_usuario cu WHERE cu.id_usuario = p_id_usuario);
BEGIN
  WITH dias AS (
    SELECT DISTINCT e.fecha_local AS d FROM diario.entradas e
     WHERE e.id_usuario = p_id_usuario AND e.fecha_hora_registro <= p_fecha_calculo),
  g AS (SELECT d, d - (row_number() OVER (ORDER BY d))::integer AS grp FROM dias),
  r AS (SELECT max(d) AS fin, count(*)::integer AS n FROM g GROUP BY grp)
  SELECT COALESCE((SELECT sum(n) FROM r), 0)::integer,
         COALESCE((SELECT n FROM r WHERE fin >= v_hoy ORDER BY fin DESC LIMIT 1), 0),
         COALESCE((SELECT max(n) FROM r), 0),
         (SELECT max(fin) FROM r)
    INTO v_total, v_activa, v_max, v_ultimo;

  INSERT INTO diario.metricas_actividad_usuario AS m
         (id_usuario, total_dias_activos, racha_activa, racha_maxima_historica, fecha_ultimo_dia_activo,
          marca_temporal_calculo, calculo_completo)
  VALUES (p_id_usuario, v_total, v_activa, v_max, v_ultimo, p_fecha_calculo, v_completo)
  ON CONFLICT (id_usuario) DO UPDATE
     SET total_dias_activos = EXCLUDED.total_dias_activos, racha_activa = EXCLUDED.racha_activa,
         racha_maxima_historica = EXCLUDED.racha_maxima_historica,
         fecha_ultimo_dia_activo = EXCLUDED.fecha_ultimo_dia_activo,
         marca_temporal_calculo = EXCLUDED.marca_temporal_calculo, calculo_completo = EXCLUDED.calculo_completo;
END $$;

-- ----------------------------------------------------------------------------- CÁLCULO SEMANAL
-- p_unidades: [{"id_unidad_temporal": uuid, "fecha_inicio_efectiva": "YYYY-MM-DD", "fecha_fin_efectiva": "YYYY-MM-DD"}, ...]
--   fechas de Bogotá, inclusive, sin solapamiento, ya desplazadas por pausas (RF-22).
-- Calcula las unidades ya iniciadas (inicio <= hoy). La unidad en curso se mide sobre sus días totales.
-- Elimina filas de unidades que ya no aplican (p. ej. una pausa nueva desplazó el cronograma).
-- Días fuera de toda unidad (pausas, después del fin del programa) no cuentan en ninguna semana.
CREATE FUNCTION diario.refrescar_metricas_semanales(
  p_id_usuario uuid, p_unidades jsonb, p_fecha_calculo timestamp with time zone DEFAULT clock_timestamp())
RETURNS integer LANGUAGE plpgsql AS $$
DECLARE
  v_hoy date := (p_fecha_calculo AT TIME ZONE 'America/Bogota')::date;
  v_min integer := diario.parametro_entero('frecuencia_minima_semanal');
  v_opt integer := diario.parametro_entero('frecuencia_optima_semanal');
  v_n integer;
BEGIN
  IF p_unidades IS NULL OR jsonb_typeof(p_unidades) <> 'array' THEN
    RAISE EXCEPTION USING ERRCODE = 'DR010', MESSAGE = 'DIARIO_CONSULTA_INVALIDA', DETAIL = 'p_unidades debe ser un arreglo';
  END IF;

  BEGIN
    CREATE TEMP TABLE IF NOT EXISTS tmp_unidades (id uuid, ini date, fin date) ON COMMIT DROP;
    TRUNCATE tmp_unidades;
    INSERT INTO tmp_unidades
    SELECT (e ->> 'id_unidad_temporal')::uuid, (e ->> 'fecha_inicio_efectiva')::date, (e ->> 'fecha_fin_efectiva')::date
      FROM jsonb_array_elements(p_unidades) e;
  EXCEPTION WHEN invalid_text_representation OR invalid_datetime_format OR datetime_field_overflow THEN
    RAISE EXCEPTION USING ERRCODE = 'DR010', MESSAGE = 'DIARIO_CONSULTA_INVALIDA', DETAIL = 'Formato de unidad inválido';
  END;

  IF EXISTS (SELECT 1 FROM tmp_unidades WHERE id IS NULL OR ini IS NULL OR fin IS NULL OR fin < ini)
     OR (SELECT count(*) FROM tmp_unidades) <> (SELECT count(DISTINCT id) FROM tmp_unidades)
     OR EXISTS (SELECT 1 FROM tmp_unidades a JOIN tmp_unidades b ON a.id <> b.id AND a.ini <= b.fin AND b.ini <= a.fin) THEN
    RAISE EXCEPTION USING ERRCODE = 'DR010', MESSAGE = 'DIARIO_CONSULTA_INVALIDA', DETAIL = 'Unidades nulas, invertidas, repetidas o solapadas';
  END IF;

  DELETE FROM diario.metricas_actividad_semanal s
   WHERE s.id_usuario = p_id_usuario
     AND NOT EXISTS (SELECT 1 FROM tmp_unidades u WHERE u.id = s.id_unidad_temporal AND u.ini <= v_hoy);

  INSERT INTO diario.metricas_actividad_semanal AS s
         (id_usuario, id_unidad_temporal, fecha_inicio_efectiva, fecha_fin_efectiva, frecuencia_uso_semanal,
          porcentaje_cumplimiento_minimo, porcentaje_cumplimiento_optimo, marca_temporal_calculo)
  SELECT p_id_usuario, u.id, u.ini, u.fin, f.n,
         round(LEAST(f.n::numeric / v_min, 1) * 100, 1),
         round(LEAST(f.n::numeric / v_opt, 1) * 100, 1),
         p_fecha_calculo
    FROM tmp_unidades u
    CROSS JOIN LATERAL (
      SELECT count(DISTINCT e.fecha_local)::smallint AS n FROM diario.entradas e
       WHERE e.id_usuario = p_id_usuario AND e.fecha_hora_registro <= p_fecha_calculo
         AND e.fecha_local BETWEEN u.ini AND LEAST(u.fin, v_hoy)) f
   WHERE u.ini <= v_hoy
  ON CONFLICT (id_usuario, id_unidad_temporal) DO UPDATE
     SET fecha_inicio_efectiva = EXCLUDED.fecha_inicio_efectiva, fecha_fin_efectiva = EXCLUDED.fecha_fin_efectiva,
         frecuencia_uso_semanal = EXCLUDED.frecuencia_uso_semanal,
         porcentaje_cumplimiento_minimo = EXCLUDED.porcentaje_cumplimiento_minimo,
         porcentaje_cumplimiento_optimo = EXCLUDED.porcentaje_cumplimiento_optimo,
         marca_temporal_calculo = EXCLUDED.marca_temporal_calculo;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END $$;

-- Recálculo completo en una transacción: lo invoca el worker del outbox (y la lectura perezosa si trae unidades).
-- p_unidades NULL = el usuario no tiene cronograma: solo métricas de usuario, calculo_completo = false.
CREATE FUNCTION diario.recalcular_metricas(
  p_id_usuario uuid, p_unidades jsonb DEFAULT NULL, p_fecha_calculo timestamp with time zone DEFAULT clock_timestamp())
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM diario.refrescar_metricas_actividad(p_id_usuario, p_fecha_calculo);
  IF p_unidades IS NOT NULL THEN
    PERFORM diario.refrescar_metricas_semanales(p_id_usuario, p_unidades, p_fecha_calculo);
  END IF;
END $$;

-- Lectura para M-05 (RF-51) y M-08 (RF-77, RF-76 longitudinal).
CREATE FUNCTION diario.listar_metricas_semanales(p_id_usuario uuid)
RETURNS TABLE (id_unidad_temporal uuid, fecha_inicio_efectiva date, fecha_fin_efectiva date, dias_unidad smallint,
               frecuencia_uso_semanal smallint, porcentaje_cumplimiento_minimo numeric, porcentaje_cumplimiento_optimo numeric,
               marca_temporal_calculo timestamp with time zone)
LANGUAGE sql STABLE AS $$
  SELECT s.id_unidad_temporal, s.fecha_inicio_efectiva, s.fecha_fin_efectiva, s.dias_unidad, s.frecuencia_uso_semanal,
         s.porcentaje_cumplimiento_minimo, s.porcentaje_cumplimiento_optimo, s.marca_temporal_calculo
    FROM diario.metricas_actividad_semanal s
   WHERE s.id_usuario = p_id_usuario
   ORDER BY s.fecha_inicio_efectiva
$$;

-- ----------------------------------------------------------------------------- PERMISOS
REVOKE ALL ON FUNCTION diario.refrescar_metricas_semanales(uuid, jsonb, timestamp with time zone),
                       diario.recalcular_metricas(uuid, jsonb, timestamp with time zone),
                       diario.listar_metricas_semanales(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION diario.refrescar_metricas_semanales(uuid, jsonb, timestamp with time zone),
                          diario.recalcular_metricas(uuid, jsonb, timestamp with time zone),
                          diario.listar_metricas_semanales(uuid) TO dev_backend, dba;
-- Métricas derivadas (no protegidas por RF-46): el recálculo puede eliminar filas obsoletas.
GRANT DELETE ON diario.metricas_actividad_semanal TO dev_backend;

COMMENT ON TABLE diario.metricas_actividad_semanal IS 'RF-50. Una fila por unidad iniciada; fechas efectivas según RF-22 (M-4). Pausas y post-programa no cuentan en ninguna semana.';

COMMIT;