-- Valor agregado por separado: PostgreSQL exige confirmar el enum antes de usarlo.
ALTER TYPE usuario.estado_cuenta_enum ADD VALUE IF NOT EXISTS 'INACTIVA';
