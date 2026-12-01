-- =============================================================================
-- BRISA · Acciones generales en la bitácora de auditoría (RF-123)
-- Motivo: la bitácora registra ahora toda escritura con sesión de cualquier
--   módulo (cronograma, chat, usuarios...), no solo las acciones de M-8.
--   La acción se clasifica por el método HTTP:
--     POST -> REGISTRO, PUT/PATCH -> MODIFICACION, DELETE -> ELIMINACION.
-- Solo agrega valores al enum; no cambia tablas ni datos existentes.
-- =============================================================================
ALTER TYPE "administrativo"."accion_admin_enum" ADD VALUE IF NOT EXISTS 'REGISTRO';
ALTER TYPE "administrativo"."accion_admin_enum" ADD VALUE IF NOT EXISTS 'MODIFICACION';
ALTER TYPE "administrativo"."accion_admin_enum" ADD VALUE IF NOT EXISTS 'ELIMINACION';
