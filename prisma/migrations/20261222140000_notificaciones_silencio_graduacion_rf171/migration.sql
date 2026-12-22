BEGIN;

CREATE TABLE notificaciones.usuarios_silenciados (
  id_usuario uuid PRIMARY KEY REFERENCES usuario.usuarios(id_usuario) ON DELETE CASCADE,
  id_evento_graduacion uuid NOT NULL UNIQUE,
  fecha_graduacion timestamptz NOT NULL,
  registrado_en timestamptz NOT NULL DEFAULT clock_timestamp(),
  canceladas integer CHECK (canceladas >= 0)
);

-- Serializa el inicio de una entrega y la recepción de la graduación del mismo usuario.
CREATE FUNCTION notificaciones.fn_bloquear_silencio(p_usuario uuid)
RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('notificaciones.graduacion:' || p_usuario::text, 0));
  RETURN true;
END $$;

CREATE FUNCTION notificaciones.fn_usuario_silenciado(p_usuario uuid)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT EXISTS (SELECT 1 FROM notificaciones.usuarios_silenciados WHERE id_usuario=p_usuario)
      OR EXISTS (SELECT 1 FROM gamificacion.perfil_narrativo WHERE id_usuario=p_usuario AND estado='GRADUADO')
$$;

CREATE OR REPLACE FUNCTION notificaciones.fn_estado_destinatario_motor(p_usuario uuid)
RETURNS TABLE(activo boolean, es_estudiante boolean, graduado boolean, sos_activo boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT u.estado_cuenta='ACTIVA' AND u.estado_registro='REGISTRO_COMPLETO',
         u.rol='ESTUDIANTE', notificaciones.fn_usuario_silenciado(u.id_usuario),
         EXISTS(SELECT 1 FROM chat.intervenciones_sos s WHERE s.id_usuario=u.id_usuario
           AND s.estado='EN_CURSO' AND s.fecha_activacion + interval '60 minutes' > clock_timestamp())
  FROM usuario.usuarios u WHERE u.id_usuario=p_usuario
$$;

-- La marca ya debe estar confirmada al invocar esta función. El resultado queda
-- asociado al evento original; un reintento puede terminar una cancelación fallida.
CREATE FUNCTION notificaciones.fn_cancelar_notificaciones_graduacion(p_usuario uuid)
RETURNS integer LANGUAGE plpgsql AS $$
DECLARE v_total integer;
BEGIN
  PERFORM notificaciones.fn_bloquear_silencio(p_usuario);
  IF NOT notificaciones.fn_usuario_silenciado(p_usuario) THEN RETURN 0; END IF;
  SELECT canceladas INTO v_total FROM notificaciones.usuarios_silenciados WHERE id_usuario=p_usuario;
  IF v_total IS NOT NULL THEN RETURN v_total; END IF;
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
                       WHERE e.id_notificacion=h.id_notificacion AND e.estado='ENTREGADA')
    RETURNING id_notificacion
  ), e AS (
    UPDATE notificaciones.envios_push e
       SET estado='CANCELADA', causa='GRADUACION_SIMBOLICA'
     WHERE e.id_usuario=p_usuario AND e.estado IN ('PENDIENTE','EN_PROCESO')
    RETURNING id_notificacion
  )
  SELECT (SELECT count(*) FROM h) + (SELECT count(*) FROM e WHERE id_notificacion NOT IN (SELECT id_notificacion FROM h))
    INTO v_total;
  UPDATE notificaciones.usuarios_silenciados SET canceladas=v_total
    WHERE id_usuario=p_usuario AND canceladas IS NULL;
  RETURN v_total;
END $$;

-- Una generación/encolado iniciado antes del evento tampoco deja trabajo activo después de la marca.
CREATE FUNCTION notificaciones.fn_prevenir_historial_silenciado()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.rol_destinatario='ESTUDIANTE' AND NEW.estado_entrega IN ('GENERADA','PENDIENTE') THEN
    PERFORM notificaciones.fn_bloquear_silencio(NEW.id_usuario);
    IF notificaciones.fn_usuario_silenciado(NEW.id_usuario) THEN
      NEW.estado_entrega := 'NO_ENVIADA';
      NEW.causa := 'GRADUACION_SIMBOLICA';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER tr_historial_silencio_graduacion BEFORE INSERT ON notificaciones.historial
FOR EACH ROW EXECUTE FUNCTION notificaciones.fn_prevenir_historial_silenciado();

CREATE FUNCTION notificaciones.fn_prevenir_envio_silenciado()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.estado IN ('PENDIENTE','EN_PROCESO') THEN
    PERFORM notificaciones.fn_bloquear_silencio(NEW.id_usuario);
    IF notificaciones.fn_usuario_silenciado(NEW.id_usuario) THEN
      NEW.estado := 'CANCELADA';
      NEW.causa := 'GRADUACION_SIMBOLICA';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER tr_envios_silencio_graduacion BEFORE INSERT ON notificaciones.envios_push
FOR EACH ROW EXECUTE FUNCTION notificaciones.fn_prevenir_envio_silenciado();

REVOKE ALL ON FUNCTION notificaciones.fn_usuario_silenciado(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION notificaciones.fn_bloquear_silencio(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION notificaciones.fn_cancelar_notificaciones_graduacion(uuid) FROM PUBLIC;
DO $$ DECLARE r text; BEGIN
  FOREACH r IN ARRAY ARRAY['dev_backend','brisa_app','brisa_rw','dba'] LOOP
    IF EXISTS (SELECT FROM pg_roles WHERE rolname=r) THEN
      EXECUTE format('GRANT SELECT, INSERT ON notificaciones.usuarios_silenciados TO %I',r);
      EXECUTE format('GRANT UPDATE(canceladas) ON notificaciones.usuarios_silenciados TO %I',r);
      EXECUTE format('GRANT EXECUTE ON FUNCTION notificaciones.fn_usuario_silenciado(uuid), notificaciones.fn_bloquear_silencio(uuid), notificaciones.fn_cancelar_notificaciones_graduacion(uuid) TO %I',r);
    END IF;
  END LOOP;
END $$;
COMMIT;
