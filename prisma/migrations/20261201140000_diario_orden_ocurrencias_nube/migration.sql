-- RF-49: conserva hasta cuándo se evaluaron ocurrencias y serializa el reemplazo de la nube por titular.
-- Las sugerencias preexistentes conservan su fecha original de presentación.
ALTER TABLE diario.sugerencias_registro ADD COLUMN ocurrencias_evaluadas_hasta timestamptz;

CREATE FUNCTION diario.generar_sugerencia(
  p_id_usuario uuid, p_evento diario.evento_activacion_enum, p_clave_ocurrencia text, p_ocurrencias_evaluadas_hasta timestamptz)
RETURNS TABLE (id_sugerencia uuid, evento_activacion diario.evento_activacion_enum, categoria diario.categoria_palabra_enum,
               palabras jsonb, max_seleccion integer, motivo_omision text)
LANGUAGE plpgsql VOLATILE AS $$
#variable_conflict use_column
DECLARE
  v_clave text := btrim(COALESCE(p_clave_ocurrencia, ''));
  v_min integer := GREATEST(8, diario.parametro_entero('nube_min_palabras'));
  v_max integer := LEAST(12, diario.parametro_entero('nube_max_palabras'));
  v_sel integer := diario.parametro_entero('nube_max_seleccion');
  v_version integer;
  v_cat diario.categoria_palabra_enum;
  v_disp integer;
  v_tomar integer;
  v_palabras jsonb;
  v_id uuid;
  s diario.sugerencias_registro%ROWTYPE;
BEGIN
  IF v_clave = '' OR p_ocurrencias_evaluadas_hasta IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'DR010', MESSAGE = 'DIARIO_CONSULTA_INVALIDA', DETAIL = 'Identificación de ocurrencia incompleta';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM usuario.usuarios u WHERE u.id_usuario = p_id_usuario
                    AND u.rol::text = 'ESTUDIANTE' AND u.estado_cuenta::text = 'ACTIVA')
     OR NOT diario.consentimiento_vigente(p_id_usuario) THEN
    RETURN QUERY SELECT NULL::uuid, p_evento, NULL::diario.categoria_palabra_enum, NULL::jsonb, v_sel, 'SIN_CONSENTIMIENTO'::text;
    RETURN;
  END IF;

  -- Serializa reenvíos y reemplazos por titular, incluso entre instancias del backend.
  PERFORM pg_advisory_xact_lock(49, hashtext(p_id_usuario::text));

  SELECT * INTO s FROM diario.sugerencias_registro r
   WHERE r.id_usuario = p_id_usuario AND r.evento_activacion = p_evento AND r.clave_ocurrencia = v_clave;
  IF FOUND THEN
    IF s.estado = 'MOSTRADA' THEN
      RETURN QUERY SELECT s.id_sugerencia, s.evento_activacion, s.categoria, s.palabras_mostradas, v_sel, NULL::text;
    ELSE
      RETURN QUERY SELECT NULL::uuid, p_evento, s.categoria, NULL::jsonb, v_sel, 'OCURRENCIA_YA_RESPONDIDA'::text;
    END IF;
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM diario.sugerencias_registro r WHERE r.id_usuario = p_id_usuario
             AND COALESCE(r.ocurrencias_evaluadas_hasta, r.fecha_mostrada) >= p_ocurrencias_evaluadas_hasta) THEN
    RETURN QUERY SELECT NULL::uuid, p_evento, NULL::diario.categoria_palabra_enum, NULL::jsonb, v_sel, 'OCURRENCIA_ANTERIOR'::text;
    RETURN;
  END IF;

  SELECT v.version INTO v_version FROM diario.versiones_catalogo v WHERE v.tipo_catalogo = 'BANCO_PALABRAS' AND v.vigente;
  IF v_version IS NULL THEN
    RETURN QUERY SELECT NULL::uuid, p_evento, NULL::diario.categoria_palabra_enum, NULL::jsonb, v_sel, 'BANCO_NO_VIGENTE'::text;
    RETURN;
  END IF;
  SELECT m.categoria INTO v_cat FROM diario.mapeo_evento_categoria m
   WHERE m.version_banco = v_version AND m.evento_activacion = p_evento;
  IF v_cat IS NULL THEN
    RETURN QUERY SELECT NULL::uuid, p_evento, NULL::diario.categoria_palabra_enum, NULL::jsonb, v_sel, 'SIN_MAPEO'::text;
    RETURN;
  END IF;
  SELECT count(*)::integer INTO v_disp FROM diario.banco_palabras b
   WHERE b.version_banco = v_version AND b.categoria = v_cat AND b.activo;
  IF v_disp < v_min OR v_max < v_min THEN
    RETURN QUERY SELECT NULL::uuid, p_evento, v_cat, NULL::jsonb, v_sel, 'BANCO_INSUFICIENTE'::text;
    RETURN;
  END IF;

  v_tomar := v_min + floor(random() * (LEAST(v_max, v_disp) - v_min + 1))::integer;
  SELECT jsonb_agg(jsonb_build_object('palabra', q.palabra, 'peso', q.peso)) INTO v_palabras
    FROM (SELECT b.palabra, b.peso FROM diario.banco_palabras b
           WHERE b.version_banco = v_version AND b.categoria = v_cat AND b.activo
           ORDER BY random() LIMIT v_tomar) q;

  PERFORM set_config('diario.expirando', 'on', true);
  UPDATE diario.sugerencias_registro r SET estado = 'EXPIRADA'
   WHERE r.id_usuario = p_id_usuario AND r.estado = 'MOSTRADA';
  PERFORM set_config('diario.expirando', 'off', true);

  INSERT INTO diario.sugerencias_registro (id_usuario, evento_activacion, categoria, clave_ocurrencia, palabras_mostradas, ocurrencias_evaluadas_hasta)
  VALUES (p_id_usuario, p_evento, v_cat, v_clave, v_palabras, p_ocurrencias_evaluadas_hasta)
  ON CONFLICT DO NOTHING
  RETURNING diario.sugerencias_registro.id_sugerencia INTO v_id;

  IF v_id IS NOT NULL THEN
    RETURN QUERY SELECT v_id, p_evento, v_cat, v_palabras, v_sel, NULL::text;
    RETURN;
  END IF;

  -- Carrera con otra transacción: devolver lo que ganó, si corresponde a esta ocurrencia.
  SELECT * INTO s FROM diario.sugerencias_registro r
   WHERE r.id_usuario = p_id_usuario AND r.evento_activacion = p_evento AND r.clave_ocurrencia = v_clave;
  IF FOUND AND s.estado = 'MOSTRADA' THEN
    RETURN QUERY SELECT s.id_sugerencia, s.evento_activacion, s.categoria, s.palabras_mostradas, v_sel, NULL::text;
  ELSE
    RETURN QUERY SELECT NULL::uuid, p_evento, v_cat, NULL::jsonb, v_sel, 'CONCURRENCIA'::text;
  END IF;
END $$;

-- Mantiene la firma anterior para consumidores SQL que ya la utilicen.
CREATE OR REPLACE FUNCTION diario.generar_sugerencia(
  p_id_usuario uuid, p_evento diario.evento_activacion_enum, p_clave_ocurrencia text)
RETURNS TABLE (id_sugerencia uuid, evento_activacion diario.evento_activacion_enum, categoria diario.categoria_palabra_enum,
               palabras jsonb, max_seleccion integer, motivo_omision text)
LANGUAGE sql VOLATILE AS $$
  SELECT * FROM diario.generar_sugerencia(p_id_usuario, p_evento, p_clave_ocurrencia, clock_timestamp())
$$;

REVOKE ALL ON FUNCTION diario.generar_sugerencia(uuid, diario.evento_activacion_enum, text, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION diario.generar_sugerencia(uuid, diario.evento_activacion_enum, text, timestamptz) TO dev_backend, dba;
