BEGIN;

-- RF-171: el envío ya no retiene su transacción mientras espera al proveedor.
-- Lo que está en camino (EN_PROCESO con despacho_iniciado_en) no se cancela: al
-- volver la respuesta, o al conciliar un envío abandonado, se guarda su resultado.
-- Una llamada posterior cierra lo que siga pendiente sin cambiar el total registrado.
CREATE OR REPLACE FUNCTION notificaciones.fn_cancelar_notificaciones_graduacion(p_usuario uuid)
RETURNS integer LANGUAGE plpgsql AS $$
DECLARE v_previo integer; v_total integer;
BEGIN
  PERFORM notificaciones.fn_bloquear_silencio(p_usuario);
  IF NOT notificaciones.fn_usuario_silenciado(p_usuario) THEN RETURN 0; END IF;
  SELECT canceladas INTO v_previo FROM notificaciones.usuarios_silenciados WHERE id_usuario=p_usuario;
  -- Una entrega aceptada antes de la marca conserva su resultado aunque todavía
  -- no se hubiera conciliado el historial.
  UPDATE notificaciones.historial h SET estado_entrega='ENTREGADA', causa=NULL, entregado_en=e.entregado_en
  FROM notificaciones.envios_push e WHERE h.id_notificacion=e.id_notificacion AND h.id_usuario=p_usuario
    AND h.estado_entrega='PENDIENTE' AND e.estado='ENTREGADA';
  WITH h AS (
    UPDATE notificaciones.historial h
       SET estado_entrega='CANCELADA', causa='GRADUACION_SIMBOLICA'
     WHERE h.id_usuario=p_usuario AND h.rol_destinatario='ESTUDIANTE'
       AND h.estado_entrega IN ('GENERADA','PENDIENTE')
       AND NOT EXISTS (SELECT 1 FROM notificaciones.envios_push e
                       WHERE e.id_notificacion=h.id_notificacion
                         AND (e.estado='ENTREGADA'
                           OR (e.estado='EN_PROCESO' AND e.despacho_iniciado_en IS NOT NULL)))
    RETURNING id_notificacion
  ), e AS (
    UPDATE notificaciones.envios_push e
       SET estado='CANCELADA', causa='GRADUACION_SIMBOLICA'
     WHERE e.id_usuario=p_usuario
       AND (e.estado='PENDIENTE' OR (e.estado='EN_PROCESO' AND e.despacho_iniciado_en IS NULL))
    RETURNING id_notificacion
  )
  SELECT (SELECT count(*) FROM h) + (SELECT count(*) FROM e WHERE id_notificacion NOT IN (SELECT id_notificacion FROM h))
    INTO v_total;
  IF v_previo IS NOT NULL THEN RETURN v_previo; END IF;
  UPDATE notificaciones.usuarios_silenciados SET canceladas=v_total
    WHERE id_usuario=p_usuario AND canceladas IS NULL;
  RETURN v_total;
END $$;

COMMIT;
