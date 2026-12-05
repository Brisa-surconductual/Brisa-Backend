-- =============================================================================
-- BRISA · Semilla del catálogo de módulos destino (cronograma.modulos_sistema)
-- Motivo: ninguna migración cargaba el catálogo. La base reconstruida desde
--   las migraciones quedó con la tabla vacía, GET /cronograma/modulos-destino
--   respondía [] y no se podía asociar un recurso a un contenido (RF-154) ni,
--   por tanto, activar un cronograma con contenidos (RF-21).
-- Se usan los mismos id_modulo del respaldo de Supabase para que coincidan las
--   referencias entre entornos. Es idempotente: si el módulo ya existe (por id o
--   por código) no se modifica, ni siquiera su campo activo.
-- Solo inserta datos; no cambia tablas ni columnas.
-- =============================================================================

INSERT INTO cronograma.modulos_sistema (id_modulo, codigo_modulo, nombre_modulo, activo)
VALUES
  ('00000000-0000-4000-8000-000000000003', 'CHAT',   'Chat',           true),
  ('00000000-0000-4000-8000-000000000004', 'DIARIO', 'Diario',         true),
  ('00000000-0000-4000-8000-000000000005', 'SEGUIM', 'Seguimiento',    true),
  ('00000000-0000-4000-8000-000000000006', 'GAMIF',  'Gamificación',   true),
  ('00000000-0000-4000-8000-000000000007', 'NOTIF',  'Notificaciones', true)
ON CONFLICT DO NOTHING;
