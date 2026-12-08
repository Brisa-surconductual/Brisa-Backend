-- =============================================================================
-- BRISA · Conversación del chat por unidad temporal (M03 × M04)
-- RF: RF-09..16, RF-22, RF-24, RF-25, RF-26, RF-29.
--   1. Un flujo GRUPAL se liga a una unidad temporal; hay a lo sumo uno
--      publicado por unidad. Los flujos anteriores (sin unidad) se conservan.
--   2. Cada nodo indica el día de la unidad (1..N) en que se habilita.
--   3. Publicar archiva solo el publicado anterior de LA MISMA unidad (antes:
--      cualquier grupal publicado).
--   4. Los contenidos toman las fechas de su unidad temporal.
--   5. Apertura de un día de la unidad para un usuario: 00:00 de Colombia,
--      corrida por sus pausas administrativas.
-- =============================================================================

BEGIN;

-- ── 1. Flujo ligado a la unidad temporal ────────────────────────────────────

ALTER TABLE chat.flujo_conversacion
  ADD COLUMN IF NOT EXISTS id_unidad_temporal uuid;

ALTER TABLE chat.flujo_conversacion
  DROP CONSTRAINT IF EXISTS fk_flujo_unidad_temporal;
ALTER TABLE chat.flujo_conversacion
  ADD CONSTRAINT fk_flujo_unidad_temporal
  FOREIGN KEY (id_unidad_temporal)
  REFERENCES cronograma.unidades_temporales (id_unidad_temporal)
  ON DELETE SET NULL;

ALTER TABLE chat.flujo_conversacion
  DROP CONSTRAINT IF EXISTS ck_flujo_unidad_solo_grupal;
ALTER TABLE chat.flujo_conversacion
  ADD CONSTRAINT ck_flujo_unidad_solo_grupal
  CHECK (id_unidad_temporal IS NULL OR modalidad = 'GRUPAL'::chat.modalidad_enum);

CREATE INDEX IF NOT EXISTS ix_flujo_unidad_temporal
  ON chat.flujo_conversacion (id_unidad_temporal);

-- El único grupal publicado pasa a ser por unidad; el flujo anterior (sin
-- unidad) conserva su propio índice.
DROP INDEX IF EXISTS chat.uq_flujo_publicado_grupal;
CREATE UNIQUE INDEX uq_flujo_publicado_grupal
  ON chat.flujo_conversacion (modalidad)
  WHERE estado = 'PUBLICADO'::chat.estado_flujo_enum
    AND modalidad = 'GRUPAL'::chat.modalidad_enum
    AND id_unidad_temporal IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_flujo_publicado_unidad
  ON chat.flujo_conversacion (id_unidad_temporal)
  WHERE estado = 'PUBLICADO'::chat.estado_flujo_enum
    AND id_unidad_temporal IS NOT NULL;

COMMENT ON COLUMN chat.flujo_conversacion.id_unidad_temporal IS
  'Unidad temporal de la conversación (solo GRUPAL). NULL: SOS, personalizado o flujo anterior a la conversación por unidad.';

-- ── 2. Día de la unidad en el nodo ──────────────────────────────────────────

ALTER TABLE chat.nodos ADD COLUMN IF NOT EXISTS dia_unidad integer;
ALTER TABLE chat.nodos DROP CONSTRAINT IF EXISTS ck_nodos_dia_unidad;
ALTER TABLE chat.nodos
  ADD CONSTRAINT ck_nodos_dia_unidad CHECK (dia_unidad IS NULL OR dia_unidad >= 1);

COMMENT ON COLUMN chat.nodos.dia_unidad IS
  'Día de la unidad temporal (1..N) en que se habilita el nodo. NULL: sin espera.';

-- ── 3. Publicar archiva el anterior de la misma unidad ─────────────────────

CREATE OR REPLACE FUNCTION chat.fn_archivar_flujo_previo()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF NEW.estado = 'PUBLICADO' THEN
    UPDATE chat.flujo_conversacion
    SET estado = 'ARCHIVADO', fecha_archivado = now()
    WHERE estado = 'PUBLICADO'
      AND modalidad = NEW.modalidad
      AND id_flujo <> NEW.id_flujo
      AND (
        NEW.modalidad = 'SOS'
        OR (NEW.modalidad = 'GRUPAL'
          AND id_unidad_temporal IS NOT DISTINCT FROM NEW.id_unidad_temporal)
        OR (NEW.modalidad = 'PERSONALIZADA'
          AND tipo_dependencia = NEW.tipo_dependencia
          AND tipo_craving = NEW.tipo_craving)
      );
    NEW.fecha_publicacion := now();
  END IF;
  RETURN NEW;
END;
$function$;

-- ── 4. Los contenidos usan las fechas de su unidad ─────────────────────────
-- fecha_fin de la unidad es su último día (inclusivo): el contenido termina a
-- la medianoche siguiente. Mismo calendario de plantilla (UTC) de RF-21.

CREATE OR REPLACE FUNCTION cronograma.fn_contenido_fechas_de_unidad()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'cronograma'
AS $function$
BEGIN
  SELECT unidad.fecha_inicio::timestamp AT TIME ZONE 'UTC',
         (unidad.fecha_fin + 1)::timestamp AT TIME ZONE 'UTC'
    INTO NEW.fecha_inicio_disponibilidad, NEW.fecha_fin_disponibilidad
  FROM cronograma.unidades_temporales AS unidad
  WHERE unidad.id_unidad_temporal = NEW.id_unidad_temporal;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_contenido_fechas_de_unidad
  ON cronograma.contenidos_cronograma;
CREATE TRIGGER trg_contenido_fechas_de_unidad
  BEFORE INSERT OR UPDATE OF id_unidad_temporal,
    fecha_inicio_disponibilidad, fecha_fin_disponibilidad
  ON cronograma.contenidos_cronograma
  FOR EACH ROW EXECUTE FUNCTION cronograma.fn_contenido_fechas_de_unidad();

CREATE OR REPLACE FUNCTION cronograma.fn_unidad_propagar_fechas()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'cronograma'
AS $function$
BEGIN
  -- El trigger del contenido calcula los valores definitivos.
  UPDATE cronograma.contenidos_cronograma
  SET fecha_inicio_disponibilidad = fecha_inicio_disponibilidad,
      fecha_actualizacion = now()
  WHERE id_unidad_temporal = NEW.id_unidad_temporal;
  RETURN NULL;
END;
$function$;

DROP TRIGGER IF EXISTS trg_unidad_propagar_fechas
  ON cronograma.unidades_temporales;
CREATE TRIGGER trg_unidad_propagar_fechas
  AFTER UPDATE OF fecha_inicio, fecha_fin ON cronograma.unidades_temporales
  FOR EACH ROW
  WHEN (OLD.fecha_inicio IS DISTINCT FROM NEW.fecha_inicio
     OR OLD.fecha_fin IS DISTINCT FROM NEW.fecha_fin)
  EXECUTE FUNCTION cronograma.fn_unidad_propagar_fechas();

-- Programaciones ya existentes.
UPDATE cronograma.contenidos_cronograma
SET fecha_inicio_disponibilidad = fecha_inicio_disponibilidad;

-- ── 5. Apertura de un día de la unidad para el usuario ─────────────────────

CREATE OR REPLACE FUNCTION cronograma.fn_apertura_dia_unidad_usuario(
  p_id_usuario uuid,
  p_id_unidad_temporal uuid,
  p_dia integer DEFAULT 1
)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'cronograma'
AS $function$
DECLARE
  v_id_cronograma_usuario uuid;
  v_inicio timestamptz;
  v_apertura timestamptz;
  v_pausa record;
BEGIN
  -- Día 1 de la plantilla = día de Colombia en que empezó el usuario, 00:00.
  SELECT asignacion.id_cronograma_usuario,
         date_trunc('day', asignacion.fecha_inicio_usuario, 'America/Bogota'),
         (date_trunc('day', asignacion.fecha_inicio_usuario, 'America/Bogota')
           + ((unidad.fecha_inicio - (
                SELECT MIN(primera.fecha_inicio)
                FROM cronograma.unidades_temporales AS primera
                WHERE primera.id_cronograma = unidad.id_cronograma
              )) + p_dia - 1) * INTERVAL '24 hours')
    INTO v_id_cronograma_usuario, v_inicio, v_apertura
  FROM cronograma.cronogramas_usuario AS asignacion
  INNER JOIN cronograma.unidades_temporales AS unidad
    ON unidad.id_cronograma = asignacion.id_cronograma
  WHERE asignacion.id_usuario = p_id_usuario
    AND unidad.id_unidad_temporal = p_id_unidad_temporal;

  -- NULL: la unidad no es del cronograma del usuario (o él no tiene inicio).
  IF NOT FOUND OR v_apertura IS NULL THEN
    RETURN NULL;
  END IF;

  -- Cada pausa no anulada que empieza antes de la apertura la corre.
  FOR v_pausa IN
    SELECT GREATEST(pausa.fecha_inicio_pausa, v_inicio) AS desde,
           pausa.fecha_fin_pausa AS hasta
    FROM cronograma.pausas_administrativas AS pausa
    WHERE pausa.id_cronograma_usuario = v_id_cronograma_usuario
      AND pausa.estado_pausa <> 'ANULADA'::cronograma.estado_pausa_enum
      AND pausa.fecha_fin_pausa > v_inicio
    ORDER BY pausa.fecha_inicio_pausa
  LOOP
    EXIT WHEN v_pausa.desde >= v_apertura;
    v_apertura := v_apertura + (v_pausa.hasta - v_pausa.desde);
  END LOOP;

  RETURN v_apertura;
END;
$function$;

COMMENT ON FUNCTION cronograma.fn_apertura_dia_unidad_usuario(uuid, uuid, integer) IS
  'Instante (00:00 de Colombia, corrido por pausas) en que se abre el día p_dia de la unidad para el usuario. NULL si la unidad no es de su cronograma.';

DO $$
DECLARE
  v_rol text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'brisa_rw') THEN
    GRANT EXECUTE ON FUNCTION cronograma.fn_apertura_dia_unidad_usuario(uuid, uuid, integer) TO brisa_rw;
  END IF;
  FOREACH v_rol IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = v_rol) THEN
      EXECUTE format('REVOKE ALL ON FUNCTION cronograma.fn_apertura_dia_unidad_usuario(uuid, uuid, integer) FROM %I', v_rol);
      EXECUTE format('REVOKE ALL ON FUNCTION cronograma.fn_contenido_fechas_de_unidad() FROM %I', v_rol);
      EXECUTE format('REVOKE ALL ON FUNCTION cronograma.fn_unidad_propagar_fechas() FROM %I', v_rol);
    END IF;
  END LOOP;
END
$$;

COMMIT;
