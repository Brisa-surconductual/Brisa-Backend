-- RF-53: valores para consolidar con cada respuesta. Van en una migración aparte
-- porque PostgreSQL no permite usarlos en la transacción que los crea.
ALTER TYPE chat.origen_evento_seguimiento_enum ADD VALUE IF NOT EXISTS 'RESPUESTA';
ALTER TYPE chat.tipo_evento_seguimiento_enum ADD VALUE IF NOT EXISTS 'CHAT_VARIABLE_REGISTRADA';
ALTER TYPE seguimiento.origen_consolidacion_enum ADD VALUE IF NOT EXISTS 'RESPUESTA';
ALTER TYPE seguimiento.estado_cierre_sesion_enum ADD VALUE IF NOT EXISTS 'EN_CURSO';
