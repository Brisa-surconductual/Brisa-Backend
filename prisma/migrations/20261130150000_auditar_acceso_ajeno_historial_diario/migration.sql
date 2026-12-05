-- RF-47/RF-48: bitácora de intentos explícitos de consultar un historial ajeno.
ALTER TYPE diario.tipo_evento_auditoria_enum ADD VALUE IF NOT EXISTS 'INTENTO_ACCESO_AJENO';
