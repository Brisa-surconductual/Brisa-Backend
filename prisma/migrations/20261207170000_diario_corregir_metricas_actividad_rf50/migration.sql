-- RF-50: el inicio de la participación y el del cronograma vigente tienen usos distintos.
ALTER TABLE cronograma.cronogramas_usuario
  ADD COLUMN fecha_inicio_programa timestamptz(6);

-- Recupera las cohortes que llegaron a iniciar mientras el estudiante era miembro activo.
WITH tramos AS (
  SELECT cp.id_usuario,
    c.fecha_inicio_programa::timestamp AT TIME ZONE 'America/Bogota' AS inicio,
    h.estado_nuevo, h.fecha_cambio,
    lead(h.fecha_cambio) OVER (
      PARTITION BY h.id_cohorte_participante ORDER BY h.fecha_cambio, h.id_historial
    ) AS siguiente_cambio
  FROM administrativo.cohorte_participantes_historial h
  JOIN administrativo.cohorte_participantes cp USING (id_cohorte_participante)
  JOIN administrativo.cohortes c USING (id_cohorte)
), inicios AS (
  SELECT id_usuario,
    min(inicio) FILTER (
      WHERE greatest(inicio, fecha_cambio) <= CURRENT_TIMESTAMP
        AND (siguiente_cambio IS NULL OR greatest(inicio, fecha_cambio) < siguiente_cambio)
    ) AS inicio_cohorte,
    min(fecha_cambio) AS primera_activacion
  FROM tramos
  WHERE estado_nuevo = 'ACTIVO'
  GROUP BY id_usuario
)
UPDATE cronograma.cronogramas_usuario cu
SET fecha_inicio_programa = least(cu.fecha_inicio_usuario, (
  SELECT least(i.inicio_cohorte,
    -- Una asignación existente antes de la primera membresía activa se inicializó en el cronograma base.
    CASE WHEN cu.fecha_creacion < i.primera_activacion THEN cu.fecha_creacion END)
  FROM inicios i WHERE i.id_usuario = cu.id_usuario
));

CREATE FUNCTION cronograma.fn_conservar_inicio_programa() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND COALESCE(OLD.fecha_inicio_programa, OLD.fecha_inicio_usuario) <= statement_timestamp() THEN
    NEW.fecha_inicio_programa := COALESCE(OLD.fecha_inicio_programa, OLD.fecha_inicio_usuario);
  ELSE
    NEW.fecha_inicio_programa := NEW.fecha_inicio_usuario;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_conservar_inicio_programa
BEFORE INSERT OR UPDATE OF fecha_inicio_usuario, fecha_inicio_programa ON cronograma.cronogramas_usuario
FOR EACH ROW EXECUTE FUNCTION cronograma.fn_conservar_inicio_programa();

REVOKE ALL ON FUNCTION cronograma.fn_conservar_inicio_programa() FROM PUBLIC;
GRANT SELECT (fecha_inicio_programa) ON cronograma.cronogramas_usuario TO dev_backend, dba;

-- El récord puede superar el total vigente si el cálculo excluye datos antes contabilizados.
ALTER TABLE diario.metricas_actividad_usuario
  ADD COLUMN inicio_programa_calculado timestamptz(6),
  DROP CONSTRAINT ck_racha_vs_total,
  ADD CONSTRAINT ck_racha_activa_vs_total CHECK (racha_activa <= total_dias_activos);

CREATE OR REPLACE FUNCTION diario.calcular_metricas_actividad(p_id_usuario uuid, p_fecha_calculo timestamptz)
RETURNS TABLE (
  total_dias_activos integer, racha_activa integer, racha_maxima_historica integer,
  fecha_ultimo_dia_activo date, calculo_completo boolean, entradas_procesadas integer,
  entradas_anteriores_al_programa jsonb
)
LANGUAGE sql STABLE AS $$
  WITH programa AS (
    SELECT (
      SELECT COALESCE(cu.fecha_inicio_programa, cu.fecha_inicio_usuario)
      FROM cronograma.cronogramas_usuario cu WHERE cu.id_usuario = p_id_usuario
    ) AS inicio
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

CREATE OR REPLACE FUNCTION diario.refrescar_metricas_actividad(
  p_id_usuario uuid, p_fecha_calculo timestamptz DEFAULT clock_timestamp()
) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  v_calculo record;
  v_completo boolean;
BEGIN
  PERFORM pg_advisory_xact_lock(50, hashtext(p_id_usuario::text));

  SELECT c.*, COALESCE(cu.fecha_inicio_programa, cu.fecha_inicio_usuario) AS inicio_programa,
    f.entradas_futuras
  INTO STRICT v_calculo
  FROM diario.calcular_metricas_actividad(p_id_usuario, p_fecha_calculo) c
  LEFT JOIN cronograma.cronogramas_usuario cu ON cu.id_usuario = p_id_usuario
  CROSS JOIN LATERAL (
    SELECT COALESCE(jsonb_agg(e.id_entrada ORDER BY e.id_entrada), '[]'::jsonb) AS entradas_futuras
    FROM diario.entradas e
    WHERE e.id_usuario = p_id_usuario AND e.fecha_hora_registro > p_fecha_calculo
  ) f;
  v_completo := v_calculo.calculo_completo AND v_calculo.entradas_futuras = '[]'::jsonb;

  INSERT INTO diario.metricas_actividad_usuario AS m
    (id_usuario, total_dias_activos, racha_activa, racha_maxima_historica,
     fecha_ultimo_dia_activo, marca_temporal_calculo, calculo_completo, inicio_programa_calculado)
  VALUES (p_id_usuario, v_calculo.total_dias_activos, v_calculo.racha_activa, v_calculo.racha_maxima_historica,
    v_calculo.fecha_ultimo_dia_activo, p_fecha_calculo, v_completo, v_calculo.inicio_programa)
  ON CONFLICT (id_usuario) DO UPDATE SET
    total_dias_activos = EXCLUDED.total_dias_activos, racha_activa = EXCLUDED.racha_activa,
    racha_maxima_historica = greatest(m.racha_maxima_historica, EXCLUDED.racha_maxima_historica),
    fecha_ultimo_dia_activo = EXCLUDED.fecha_ultimo_dia_activo,
    marca_temporal_calculo = EXCLUDED.marca_temporal_calculo,
    calculo_completo = EXCLUDED.calculo_completo,
    inicio_programa_calculado = EXCLUDED.inicio_programa_calculado
  WHERE m.marca_temporal_calculo <= EXCLUDED.marca_temporal_calculo;

  INSERT INTO diario.auditoria_entradas (tipo_evento, id_usuario, detalle)
  VALUES ('CALCULO_METRICAS_ACTIVIDAD', p_id_usuario, jsonb_build_object(
    'fecha_calculo', p_fecha_calculo, 'entradas_procesadas', v_calculo.entradas_procesadas,
    'calculo_completo', v_completo,
    'entradas_excluidas', v_calculo.entradas_anteriores_al_programa || v_calculo.entradas_futuras,
    'entradas_posteriores_al_corte', v_calculo.entradas_futuras
  ));
END $$;

CREATE OR REPLACE FUNCTION diario.obtener_metricas_actividad(
  p_id_usuario uuid, p_ahora timestamptz DEFAULT NULL
) RETURNS TABLE (
  total_dias_activos integer, racha_activa integer, racha_maxima_historica integer, fecha_ultimo_dia_activo date,
  marca_temporal_calculo timestamptz, calculo_completo boolean, version_metricas character varying
) LANGUAGE plpgsql VOLATILE AS $$
DECLARE
  v_marca timestamptz;
  v_inicio_calculado timestamptz;
  v_inicio_programa timestamptz;
  v_corte timestamptz;
BEGIN
  PERFORM pg_advisory_xact_lock(50, hashtext(p_id_usuario::text));
  v_corte := COALESCE(p_ahora, clock_timestamp());

  SELECT m.marca_temporal_calculo, m.inicio_programa_calculado,
    COALESCE(cu.fecha_inicio_programa, cu.fecha_inicio_usuario)
  INTO v_marca, v_inicio_calculado, v_inicio_programa
  FROM (SELECT p_id_usuario AS id_usuario) titular
  LEFT JOIN diario.metricas_actividad_usuario m USING (id_usuario)
  LEFT JOIN cronograma.cronogramas_usuario cu USING (id_usuario);

  -- Una consulta retrospectiva no modifica la métrica vigente ni su récord.
  IF v_marca > v_corte THEN
    RETURN QUERY SELECT c.total_dias_activos, c.racha_activa, c.racha_maxima_historica, c.fecha_ultimo_dia_activo,
      v_corte, c.calculo_completo, m.version_metricas
    FROM diario.calcular_metricas_actividad(p_id_usuario, v_corte) c
    JOIN diario.metricas_actividad_usuario m ON m.id_usuario = p_id_usuario;
    RETURN;
  END IF;

  IF v_marca IS NULL OR v_inicio_calculado IS DISTINCT FROM v_inicio_programa
     OR (v_marca AT TIME ZONE 'America/Bogota')::date < (v_corte AT TIME ZONE 'America/Bogota')::date
     OR EXISTS (SELECT 1 FROM diario.entradas e
       WHERE e.id_usuario = p_id_usuario AND e.fecha_hora_registro > v_marca AND e.fecha_hora_registro <= v_corte)
     OR EXISTS (SELECT 1 FROM diario.eventos_entrada o
       WHERE o.id_usuario = p_id_usuario AND o.procesado_en IS NULL) THEN
    PERFORM diario.refrescar_metricas_actividad(p_id_usuario, v_corte);
  END IF;

  RETURN QUERY SELECT m.total_dias_activos, m.racha_activa, m.racha_maxima_historica, m.fecha_ultimo_dia_activo,
    m.marca_temporal_calculo, m.calculo_completo, m.version_metricas
  FROM diario.metricas_actividad_usuario m WHERE m.id_usuario = p_id_usuario;
END $$;

-- RF-51 conserva la lectura de la última instantánea y señala cuándo quedó obsoleta.
CREATE OR REPLACE FUNCTION diario.estado_vigencia_metricas(p_id_usuario uuid)
RETURNS TABLE (marca_temporal_calculo timestamptz, metricas_vigentes boolean, entradas_sin_reflejo_en_metricas integer)
LANGUAGE sql STABLE AS $$
  SELECT m.marca_temporal_calculo,
    m.id_usuario IS NOT NULL AND p.pendientes = 0
      AND m.inicio_programa_calculado IS NOT DISTINCT FROM COALESCE(cu.fecha_inicio_programa, cu.fecha_inicio_usuario)
      AND m.marca_temporal_calculo <= CURRENT_TIMESTAMP
      AND (m.marca_temporal_calculo AT TIME ZONE 'America/Bogota')::date =
          (CURRENT_TIMESTAMP AT TIME ZONE 'America/Bogota')::date,
    p.pendientes
  FROM (SELECT p_id_usuario AS id_usuario) titular
  LEFT JOIN diario.metricas_actividad_usuario m USING (id_usuario)
  LEFT JOIN cronograma.cronogramas_usuario cu USING (id_usuario)
  CROSS JOIN LATERAL (
    SELECT count(*)::integer AS pendientes
    FROM diario.entradas e
    WHERE e.id_usuario = p_id_usuario AND e.fecha_hora_registro <= CURRENT_TIMESTAMP
      AND (m.marca_temporal_calculo IS NULL OR e.fecha_hora_registro > m.marca_temporal_calculo)
  ) p;
$$;

-- RF-22: fecha_fin es inclusiva. Se proyecta la frontera exclusiva que usa Diario.
CREATE OR REPLACE FUNCTION cronograma.fn_unidades_efectivas_usuario(p_id_usuario uuid)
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
        p_id_usuario, fecha_inicio_usuario + (fecha_fin - origen + 1) * interval '24 hours', false
      ) AS fin
    FROM plantilla
  ), dias AS (
    SELECT *,
      (ini AT TIME ZONE 'America/Bogota')::date AS dia_inicio,
      ((fin - interval '1 microsecond') AT TIME ZONE 'America/Bogota')::date AS dia_fin,
      lead((ini AT TIME ZONE 'America/Bogota')::date) OVER (ORDER BY ini, id_unidad_temporal) AS siguiente
    FROM proyectadas
  )
  SELECT id_unidad_temporal, dia_inicio, least(dia_fin, siguiente - 1), ini, fin
  FROM dias ORDER BY ini, id_unidad_temporal;
$$;

CREATE OR REPLACE FUNCTION diario.indice_actividad_binaria(p_id_usuario uuid, p_fecha_inicio date, p_fecha_fin date)
RETURNS TABLE (fecha date, actividad smallint)
LANGUAGE sql STABLE AS $$
  SELECT d::date, (EXISTS (
    SELECT 1 FROM diario.entradas e
    WHERE e.id_usuario = p_id_usuario AND e.fecha_local = d::date
      AND e.fecha_hora_registro <= CURRENT_TIMESTAMP
      AND (p.inicio IS NULL OR e.fecha_hora_registro >= p.inicio)
  ))::integer::smallint
  FROM generate_series(p_fecha_inicio, p_fecha_fin, interval '1 day') AS d
  CROSS JOIN (
    SELECT COALESCE(cu.fecha_inicio_programa, cu.fecha_inicio_usuario) AS inicio
    FROM (SELECT p_id_usuario AS id_usuario) titular
    LEFT JOIN cronograma.cronogramas_usuario cu USING (id_usuario)
  ) p;
$$;
