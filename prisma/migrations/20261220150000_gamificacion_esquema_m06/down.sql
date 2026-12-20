-- Revierte 20261220150000_gamificacion_esquema_m06 (HU #679). Prisma no ejecuta
-- este archivo; se corre a mano:  psql -v ON_ERROR_STOP=1 -f down.sql
-- ADVERTENCIA: elimina todos los datos de M-06.
BEGIN;

-- Se lleva tablas, tipos, funciones y los permisos por defecto del esquema.
DROP SCHEMA gamificacion CASCADE;

DELETE FROM public._prisma_migrations
WHERE migration_name = '20261220150000_gamificacion_esquema_m06';

COMMIT;
