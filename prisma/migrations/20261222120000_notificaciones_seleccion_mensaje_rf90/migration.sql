BEGIN;

-- RF-90 filtra por tipo y estado (índice existente) y por las marcas temporales.
CREATE INDEX ix_mensajes_notificacion_momentos_activos
  ON notificaciones.mensajes_notificacion USING gin (momentos)
  WHERE estado = 'ACTIVO' AND validado_en IS NOT NULL;

-- La no repetición usa la entrega efectiva, no la fecha de creación del aviso.
CREATE INDEX ix_historial_usuario_entrega_mensaje
  ON notificaciones.historial (id_usuario, entregado_en) INCLUDE (id_mensaje)
  WHERE estado_entrega = 'ENTREGADA' AND id_mensaje IS NOT NULL;

COMMIT;
