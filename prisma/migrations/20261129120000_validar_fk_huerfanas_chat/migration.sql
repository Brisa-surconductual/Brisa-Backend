-- =============================================================================
-- BRISA · Validar las FK que 20261128150000_restaurar_post_data_esquemas dejó NOT VALID
-- Motivo: la restauración sin la sección post-data dejó filas de chat que apuntan a
--   - 16 usuarios que ya no existen en usuario.usuarios (uno de ellos es el autor de
--     todos los flujos, nodos y registros de auditoría del chat), y
--   - contenidos de cronograma que no existen (cronograma está vacío).
-- Decisión (2026-11-29): no borrar datos.
--   1. Se recrean los usuarios faltantes como cuentas HISTÓRICAS:
--        estado_cuenta = BLOQUEADA     -> el login las rechaza (solo admite ACTIVA)
--        correo historico+<id>@brisa.invalid (dominio reservado, no recibe correo)
--        contrasena_hash de un secreto aleatorio descartado
--        rol ADMINISTRATIVO si aparece como autor/actor; ESTUDIANTE en otro caso
--      Así no se tocan tablas inmutables (auditoria_arboles, historial_nodos).
--   2. Las FK opcionales hacia contenidos inexistentes se ponen en NULL.
--   3. Se validan todas las FK NOT VALID.
-- Genérica e idempotente: actúa sobre las FK NOT VALID que haya. En una BD construida
-- desde cero no hay ninguna y no hace nada.
-- Cuentas históricas creadas:
--   SELECT * FROM usuario.usuarios WHERE correo_electronico LIKE 'historico+%@brisa.invalid';
-- =============================================================================

-- ----------------------------------------------------------------------------- 1. USUARIOS HISTÓRICOS
DO $$
DECLARE
  r record;
  v_n integer;
BEGIN
  -- Columnas de autoría primero, para que esos usuarios queden como ADMINISTRATIVO.
  FOR r IN
    SELECT c.conrelid::regclass AS tabla, a.attname AS columna,
           a.attname IN ('creado_por', 'id_actor', 'administrador_responsable') AS es_autoria
      FROM pg_constraint c
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
     WHERE c.contype = 'f' AND NOT c.convalidated
       AND c.confrelid = 'usuario.usuarios'::regclass
       AND array_length(c.conkey, 1) = 1
     ORDER BY 3 DESC, 1, 2
  LOOP
    EXECUTE format($sql$
      INSERT INTO usuario.usuarios
        (id_usuario, correo_electronico, contrasena_hash, rol, estado_registro, estado_cuenta,
         consentimiento_aceptado, registro_consumo_aceptado)
      SELECT DISTINCT t.%1$I,
             'historico+' || t.%1$I::text || '@brisa.invalid',
             '$2b$12$E4Xh68tuDr8yvcxIThT0suEK10he34D5Lv3E0DFY7l1IKCr8W2Yfy',
             %3$L::usuario.rol_enum,
             'REGISTRO_COMPLETO'::usuario.estado_registro_enum,
             'BLOQUEADA'::usuario.estado_cuenta_enum,
             false, false
        FROM %2$s t
       WHERE t.%1$I IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM usuario.usuarios u WHERE u.id_usuario = t.%1$I)
      ON CONFLICT (id_usuario) DO NOTHING
    $sql$, r.columna, r.tabla, CASE WHEN r.es_autoria THEN 'ADMINISTRATIVO' ELSE 'ESTUDIANTE' END);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n > 0 THEN
      RAISE NOTICE 'Usuarios históricos creados desde %.%: %', r.tabla, r.columna, v_n;
    END IF;
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------- 2. REFERENCIAS OPCIONALES A FILAS INEXISTENTES -> NULL
DO $$
DECLARE
  r record;
  v_n integer;
BEGIN
  FOR r IN
    SELECT c.conrelid::regclass AS tabla, a.attname AS columna,
           c.confrelid::regclass AS destino, af.attname AS columna_destino
      FROM pg_constraint c
      JOIN pg_attribute a  ON a.attrelid  = c.conrelid  AND a.attnum  = c.conkey[1]
      JOIN pg_attribute af ON af.attrelid = c.confrelid AND af.attnum = c.confkey[1]
     WHERE c.contype = 'f' AND NOT c.convalidated
       AND c.confrelid <> 'usuario.usuarios'::regclass
       AND array_length(c.conkey, 1) = 1
       AND NOT a.attnotnull
  LOOP
    EXECUTE format(
      'UPDATE %1$s t SET %2$I = NULL WHERE t.%2$I IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM %3$s p WHERE p.%4$I = t.%2$I)',
      r.tabla, r.columna, r.destino, r.columna_destino);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n > 0 THEN
      RAISE NOTICE '%.%: % referencias a % inexistentes puestas en NULL', r.tabla, r.columna, v_n, r.destino;
    END IF;
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------- 3. VALIDAR TODAS LAS FK NOT VALID
-- Si alguna sigue con huérfanos, la migración falla aquí mostrando cuál.
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT c.conrelid::regclass AS tabla, c.conname
      FROM pg_constraint c
      JOIN pg_namespace n ON n.oid = c.connamespace
     WHERE c.contype = 'f' AND NOT c.convalidated
       AND n.nspname IN ('usuario', 'chat', 'cronograma', 'administrativo', 'diario')
     ORDER BY 1, 2
  LOOP
    EXECUTE format('ALTER TABLE %s VALIDATE CONSTRAINT %I', r.tabla, r.conname);
  END LOOP;
END $$;
