-- =============================================================================
-- BRISA · diario · migración 0002 (solo valores de enum; debe confirmarse ANTES de 0003)
-- Motivo: un valor de enum agregado con ALTER TYPE ... ADD VALUE no puede usarse en la misma
-- transacción que lo crea. Por eso 0003 va en una migración aparte.
-- =============================================================================

-- RF-49: una sugerencia pendiente que es reemplazada por una ocurrencia más reciente no es
-- "ignorada" por el usuario; se marca EXPIRADA para no distorsionar la tasa de conversión.
ALTER TYPE diario.estado_sugerencia_enum ADD VALUE IF NOT EXISTS 'EXPIRADA';

-- RF-52: acción de auditoría administrativa para la lectura de diarios.
-- Toca un enum del esquema administrativo (M-8). Verifique antes con:
--   SELECT enum_range(NULL::<tipo de bitacora_auditoria.accion>);
-- y elimine este bloque si ya existe una acción equivalente que prefiera reutilizar.
DO $$
DECLARE
  v_tipo regtype;
  v_es_enum boolean;
BEGIN
  SELECT a.atttypid::regtype, (t.typtype = 'e')
    INTO v_tipo, v_es_enum
    FROM pg_attribute a
    JOIN pg_type t ON t.oid = a.atttypid
   WHERE a.attrelid = 'administrativo.bitacora_auditoria'::regclass
     AND a.attname = 'accion' AND NOT a.attisdropped;

  IF v_es_enum AND NOT EXISTS (SELECT 1 FROM pg_enum e WHERE e.enumtypid = v_tipo AND e.enumlabel = 'CONSULTA_DIARIO') THEN
    EXECUTE format('ALTER TYPE %s ADD VALUE %L', v_tipo, 'CONSULTA_DIARIO');
  END IF;
END $$;