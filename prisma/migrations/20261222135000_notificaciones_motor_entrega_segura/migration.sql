BEGIN;
-- Una exclusión por destinatario para la decisión final, las preferencias y la graduación.
CREATE FUNCTION notificaciones.fn_bloquear_entrega_motor(p_usuario uuid)
RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('notificaciones.graduacion:' || p_usuario::text, 0));
  RETURN true;
END $$;

-- Se confirma antes de llamar al proveedor; un intento abandonado con esta
-- marca tiene resultado incierto y no se vuelve a enviar ciegamente.
ALTER TABLE notificaciones.envios_push ADD COLUMN despacho_iniciado_en timestamptz;

REVOKE ALL ON FUNCTION notificaciones.fn_bloquear_entrega_motor(uuid) FROM PUBLIC;
DO $$ DECLARE r text; BEGIN
  FOREACH r IN ARRAY ARRAY['dev_backend','brisa_app','brisa_rw','dba'] LOOP
    IF EXISTS (SELECT FROM pg_roles WHERE rolname=r) THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION notificaciones.fn_bloquear_entrega_motor(uuid) TO %I',r);
      EXECUTE format('GRANT UPDATE(despacho_iniciado_en) ON notificaciones.envios_push TO %I',r);
    END IF;
  END LOOP;
END $$;
COMMIT;
