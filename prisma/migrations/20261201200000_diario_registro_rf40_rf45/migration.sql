BEGIN;

-- El backend consulta solo los campos necesarios para verificar el consentimiento.
GRANT SELECT (id_consentimiento, vigente) ON usuario.consentimientos TO dev_backend;

-- ICU hace que el conteo siga la misma gramática Unicode en Windows y Linux:
-- letras o dígitos decimales, con guion o apóstrofe entre segmentos.
CREATE OR REPLACE FUNCTION diario.contar_palabras(p_texto text) RETURNS integer
LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT AS $fn$
  SELECT count(*)::integer
  FROM regexp_matches(
    normalize(p_texto, NFC) COLLATE pg_catalog."und-x-icu",
    $re$[[:alpha:][:digit:]]+(?:['’-][[:alpha:][:digit:]]+)*$re$,
    'g'
  )
$fn$;

-- Conserva la firma consumida por otras integraciones y delega la escritura,
-- sus validaciones, el timestamp y el vínculo al procedimiento existente.
CREATE FUNCTION diario.registrar_entrada(
  p_id_usuario uuid,
  p_contenido_texto text,
  p_codigo_estado character varying,
  p_nivel_deseo_consumo smallint,
  p_deseo_no_seguro boolean,
  p_id_sugerencia uuid,
  p_conteo_cliente_palabras integer
) RETURNS TABLE (
  id_entrada uuid, fecha_hora_registro timestamptz,
  palabras integer, limite integer
)
LANGUAGE plpgsql AS $$
DECLARE
  v_texto text := normalize(p_contenido_texto, NFC);
  v_entrada uuid;
  v_fecha timestamptz;
  v_palabras integer;
  v_limite integer;
  v_detalle text;
  v_medidas text[];
BEGIN
  IF NOT diario.consentimiento_vigente(p_id_usuario) THEN
    RAISE EXCEPTION USING ERRCODE = 'DR001', MESSAGE = 'DIARIO_CONSENTIMIENTO_NO_VIGENTE';
  END IF;

  BEGIN
    SELECT r.id_entrada, r.fecha_hora_registro INTO STRICT v_entrada, v_fecha
    FROM diario.registrar_entrada(
      p_id_usuario, v_texto, p_codigo_estado, p_nivel_deseo_consumo,
      p_deseo_no_seguro, p_id_sugerencia
    ) r;
  EXCEPTION WHEN SQLSTATE 'DR003' THEN
    -- El bloque revierte entrada y outbox. El resultado conserva los números
    -- del error y permite confirmar la discrepancia por separado del registro.
    GET STACKED DIAGNOSTICS v_detalle = PG_EXCEPTION_DETAIL;
    v_medidas := regexp_match(v_detalle, '^palabras=([0-9]+) limite=([0-9]+)$');
    IF v_medidas IS NULL THEN
      RAISE;
    END IF;
    v_palabras := v_medidas[1]::integer;
    v_limite := v_medidas[2]::integer;
  END;

  IF p_conteo_cliente_palabras IS NOT NULL THEN
    v_palabras := COALESCE(v_palabras, diario.contar_palabras(v_texto));
    IF v_palabras <> p_conteo_cliente_palabras THEN
      INSERT INTO diario.auditoria_entradas (tipo_evento, id_entrada, id_usuario, id_actor, rol_actor, detalle)
      VALUES ('DISCREPANCIA_CONTEO', v_entrada, p_id_usuario, p_id_usuario, 'ESTUDIANTE',
        jsonb_build_object('conteo_cliente_palabras', p_conteo_cliente_palabras,
                           'conteo_servidor_palabras', v_palabras));
    END IF;
  END IF;

  RETURN QUERY SELECT v_entrada, v_fecha, v_palabras, v_limite;
END $$;

REVOKE ALL ON FUNCTION diario.registrar_entrada(uuid, text, character varying, smallint, boolean, uuid, integer)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION diario.registrar_entrada(uuid, text, character varying, smallint, boolean, uuid, integer)
  TO dev_backend, dba;

COMMIT;
