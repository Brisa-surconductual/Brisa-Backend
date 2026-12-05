-- Migración: cronograma_por_cohorte
-- Fecha: 2026-12-05T12:00:00.000Z
-- Descripción: el cronograma se asocia a la cohorte, no al participante.
--   - Una cohorte vigente tiene un único cronograma y un cronograma pertenece a
--     lo sumo a una cohorte vigente. El cronograma base no es asignable.
--   - Al pasar a ACTIVO en una cohorte, cronogramas_usuario toma el cronograma y
--     la fecha de inicio de la cohorte; al retirarse vuelve al base desde now().
--     Todo ocurre en la transacción que cambia la membresía (RF-125).
--   - La fecha de inicio de una cohorte solo cambia si el programa no ha
--     empezado; el cambio se propaga a sus participantes activos.
--   - Pre-chequeo y alineación de los participantes que ya son miembros activos.
-- No modifica tablas ni columnas: schema.prisma no cambia.

-- 0. PRE-CHEQUEO -------------------------------------------------------
DO $$
DECLARE
  v_detalle text;
BEGIN
  SELECT string_agg(format('cronograma %s: %s', x.id_cronograma, x.cohortes), '; ')
    INTO v_detalle
    FROM (
      SELECT c.id_cronograma, string_agg(c.nombre_cohorte, ', ' ORDER BY c.nombre_cohorte) AS cohortes
        FROM administrativo.cohortes c
       WHERE c.fecha_eliminacion IS NULL
       GROUP BY c.id_cronograma
      HAVING count(*) > 1
    ) x;
  IF v_detalle IS NOT NULL THEN
    RAISE EXCEPTION 'Migración abortada: hay cohortes vigentes que comparten cronograma. Asigne un cronograma distinto a cada una antes de migrar. %', v_detalle;
  END IF;

  SELECT string_agg(c.nombre_cohorte, ', ' ORDER BY c.nombre_cohorte)
    INTO v_detalle
    FROM administrativo.cohortes c
    JOIN cronograma.cronogramas cr ON cr.id_cronograma = c.id_cronograma
   WHERE c.fecha_eliminacion IS NULL AND cr.es_base;
  IF v_detalle IS NOT NULL THEN
    RAISE EXCEPTION 'Migración abortada: hay cohortes vigentes que usan el cronograma base. Asígneles otro cronograma antes de migrar. Cohortes: %', v_detalle;
  END IF;

  -- La alineación final escribe cronogramas_usuario, que solo admite cronogramas ACTIVO.
  SELECT string_agg(DISTINCT c.nombre_cohorte, ', ')
    INTO v_detalle
    FROM administrativo.cohorte_participantes cp
    JOIN administrativo.cohortes c ON c.id_cohorte = cp.id_cohorte
    JOIN cronograma.cronogramas cr ON cr.id_cronograma = c.id_cronograma
   WHERE cp.estado = 'ACTIVO' AND c.fecha_eliminacion IS NULL AND cr.estado <> 'ACTIVO';
  IF v_detalle IS NOT NULL THEN
    RAISE EXCEPTION 'Migración abortada: hay cohortes con participantes activos cuyo cronograma no está ACTIVO. Active el cronograma o retire a los participantes antes de migrar. Cohortes: %', v_detalle;
  END IF;
END $$;

-- 1. UN CRONOGRAMA POR COHORTE VIGENTE ---------------------------------
CREATE UNIQUE INDEX uq_cohorte_cronograma_vigente
  ON administrativo.cohortes (id_cronograma)
  WHERE fecha_eliminacion IS NULL;

-- 2. EL CRONOGRAMA BASE NO ES DE NINGUNA COHORTE -----------------------
CREATE FUNCTION administrativo.fn_cohorte_cronograma_no_base() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM cronograma.cronogramas c
              WHERE c.id_cronograma = NEW.id_cronograma AND c.es_base) THEN
    RAISE EXCEPTION 'CRONOGRAMA_BASE_NO_ASIGNABLE' USING ERRCODE = 'AD422';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_cohortes_cronograma_no_base
  BEFORE INSERT OR UPDATE OF id_cronograma ON administrativo.cohortes
  FOR EACH ROW EXECUTE FUNCTION administrativo.fn_cohorte_cronograma_no_base();

-- Misma regla vista desde M-4: un cronograma de una cohorte vigente no pasa a ser el base.
CREATE FUNCTION administrativo.fn_cronograma_base_sin_cohorte() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM administrativo.cohortes c
              WHERE c.id_cronograma = NEW.id_cronograma AND c.fecha_eliminacion IS NULL) THEN
    RAISE EXCEPTION 'CRONOGRAMA_ASIGNADO_A_COHORTE' USING ERRCODE = 'AD409';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_cronogramas_base_sin_cohorte
  BEFORE UPDATE OF es_base ON cronograma.cronogramas
  FOR EACH ROW WHEN (NEW.es_base AND NOT OLD.es_base)
  EXECUTE FUNCTION administrativo.fn_cronograma_base_sin_cohorte();

-- 3. FECHA DE INICIO EDITABLE SOLO ANTES DE EMPEZAR --------------------
-- Mover el inicio de un programa en curso haría saltar de unidad a sus participantes.
CREATE FUNCTION administrativo.fn_cohorte_fecha_inicio_editable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.fecha_inicio_programa <= (now() AT TIME ZONE 'America/Bogota')::date THEN
    RAISE EXCEPTION 'FECHA_INICIO_COHORTE_NO_EDITABLE' USING ERRCODE = 'AD409',
      DETAIL = format('El programa empezó el %s.', OLD.fecha_inicio_programa);
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_cohortes_fecha_inicio_editable
  BEFORE UPDATE OF fecha_inicio_programa ON administrativo.cohortes
  FOR EACH ROW WHEN (NEW.fecha_inicio_programa IS DISTINCT FROM OLD.fecha_inicio_programa)
  EXECUTE FUNCTION administrativo.fn_cohorte_fecha_inicio_editable();

-- 4. ALINEACIÓN DE cronogramas_usuario CON LA MEMBRESÍA ----------------
-- Única regla de sincronización, reutilizada por la membresía, la cohorte y la
-- alineación inicial. Es idempotente:
--   - con una membresía ACTIVO en una cohorte vigente: cronograma de la cohorte
--     desde su fecha_inicio_programa (medianoche de America/Bogota). Si hay más
--     de una, gana la de la cohorte ACTIVA y luego la asignación más reciente;
--   - sin ella: cronograma base desde now(), salvo que ya esté en el base.
-- Actualiza la fila existente (id_usuario es único); solo la crea si el
-- estudiante aún no la tiene. Las pausas no anuladas que ya no corresponden al
-- nuevo inicio pasan a ANULADA para no restar tiempo en el cronograma nuevo
-- (fn_ubicacion_temporal_usuario cuenta las que terminan después del inicio).
CREATE FUNCTION administrativo.fn_alinear_cronograma_participante(p_id_usuario uuid)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  v_cronograma uuid;
  v_inicio timestamptz;
  v_id_asignacion uuid;
  v_cronograma_actual uuid;
  v_inicio_actual timestamptz;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_id_usuario::text, 0));

  SELECT cu.id_cronograma_usuario, cu.id_cronograma, cu.fecha_inicio_usuario
    INTO v_id_asignacion, v_cronograma_actual, v_inicio_actual
    FROM cronograma.cronogramas_usuario cu
   WHERE cu.id_usuario = p_id_usuario
     FOR UPDATE;

  SELECT c.id_cronograma, c.fecha_inicio_programa::timestamp AT TIME ZONE 'America/Bogota'
    INTO v_cronograma, v_inicio
    FROM administrativo.cohorte_participantes cp
    JOIN administrativo.cohortes c ON c.id_cohorte = cp.id_cohorte
   WHERE cp.id_usuario = p_id_usuario AND cp.estado = 'ACTIVO' AND c.fecha_eliminacion IS NULL
   ORDER BY (c.estado = 'ACTIVA') DESC, cp.fecha_asignacion DESC, c.id_cohorte
   LIMIT 1;

  IF FOUND THEN
    IF v_cronograma_actual = v_cronograma AND v_inicio_actual = v_inicio THEN
      RETURN;
    END IF;
  ELSE
    IF EXISTS (SELECT 1 FROM cronograma.cronogramas c
                WHERE c.id_cronograma = v_cronograma_actual AND c.es_base) THEN
      RETURN;
    END IF;
    SELECT c.id_cronograma INTO v_cronograma
      FROM cronograma.cronogramas c
     WHERE c.es_base AND c.estado = 'ACTIVO';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'CRONOGRAMA_BASE_NO_DISPONIBLE' USING ERRCODE = 'AD409';
    END IF;
    v_inicio := now();
  END IF;

  IF v_id_asignacion IS NULL THEN
    INSERT INTO cronograma.cronogramas_usuario (id_usuario, id_cronograma, fecha_inicio_usuario)
    VALUES (p_id_usuario, v_cronograma, v_inicio);
    RETURN;
  END IF;

  -- Con otro cronograma, ninguna pausa pendiente del anterior aplica; con el mismo,
  -- solo las que quedarían cruzando el nuevo inicio.
  UPDATE cronograma.pausas_administrativas p
     SET estado_pausa = 'ANULADA'
   WHERE p.id_cronograma_usuario = v_id_asignacion
     AND p.estado_pausa <> 'ANULADA'
     AND p.fecha_fin_pausa > v_inicio
     AND (v_cronograma_actual IS DISTINCT FROM v_cronograma OR p.fecha_inicio_pausa < v_inicio);

  UPDATE cronograma.cronogramas_usuario
     SET id_cronograma = v_cronograma, fecha_inicio_usuario = v_inicio
   WHERE id_cronograma_usuario = v_id_asignacion;
END $$;

-- 4.1 Membresía: paso a ACTIVO o salida de ACTIVO (fn_asignar_participante,
--     fn_retirar_participante o cualquier otra escritura), en la misma transacción.
CREATE FUNCTION administrativo.fn_membresia_sincronizar_cronograma() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.estado = 'ACTIVO') IS DISTINCT FROM (TG_OP = 'UPDATE' AND OLD.estado = 'ACTIVO') THEN
    PERFORM administrativo.fn_alinear_cronograma_participante(NEW.id_usuario);
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER trg_membresia_sincronizar_cronograma
  AFTER INSERT OR UPDATE OF estado ON administrativo.cohorte_participantes
  FOR EACH ROW EXECUTE FUNCTION administrativo.fn_membresia_sincronizar_cronograma();

-- 4.2 Cohorte: cambio de fecha de inicio, de cronograma o eliminación lógica.
--     Mismo orden de bloqueo que RF-125: cohorte y luego usuarios por id.
CREATE FUNCTION administrativo.fn_cohorte_propagar_cronograma() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_usuario uuid;
BEGIN
  FOR v_usuario IN
    SELECT cp.id_usuario FROM administrativo.cohorte_participantes cp
     WHERE cp.id_cohorte = NEW.id_cohorte AND cp.estado = 'ACTIVO'
     ORDER BY cp.id_usuario
  LOOP
    PERFORM administrativo.fn_alinear_cronograma_participante(v_usuario);
  END LOOP;
  RETURN NULL;
END $$;

CREATE TRIGGER trg_cohortes_propagar_cronograma
  AFTER UPDATE OF fecha_inicio_programa, id_cronograma, fecha_eliminacion ON administrativo.cohortes
  FOR EACH ROW WHEN (
    NEW.fecha_inicio_programa IS DISTINCT FROM OLD.fecha_inicio_programa
    OR NEW.id_cronograma IS DISTINCT FROM OLD.id_cronograma
    OR NEW.fecha_eliminacion IS DISTINCT FROM OLD.fecha_eliminacion)
  EXECUTE FUNCTION administrativo.fn_cohorte_propagar_cronograma();

-- 5. ALINEACIÓN INICIAL ------------------------------------------------
DO $$
DECLARE
  v_usuario uuid;
BEGIN
  FOR v_usuario IN
    SELECT DISTINCT cp.id_usuario
      FROM administrativo.cohorte_participantes cp
      JOIN administrativo.cohortes c ON c.id_cohorte = cp.id_cohorte
     WHERE cp.estado = 'ACTIVO' AND c.fecha_eliminacion IS NULL
     ORDER BY cp.id_usuario
  LOOP
    PERFORM administrativo.fn_alinear_cronograma_participante(v_usuario);
  END LOOP;
END $$;
