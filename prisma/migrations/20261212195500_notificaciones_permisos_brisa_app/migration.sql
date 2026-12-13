-- El backend se conecta como brisa_app (docs/SDD.md) y la migración
-- notificaciones_push_base no le dio permisos: registrar una suscripción y
-- enviar respondían 500 con «permission denied for schema notificaciones».
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'brisa_app') THEN
    GRANT USAGE ON SCHEMA notificaciones TO brisa_app;

    GRANT SELECT, INSERT, DELETE ON notificaciones.suscripciones_push TO brisa_app;
    GRANT UPDATE (id_usuario, p256dh, auth, agente_usuario, ultima_verificacion_en)
      ON notificaciones.suscripciones_push TO brisa_app;

    -- El envío nunca se borra: queda como evidencia técnica de la entrega.
    GRANT SELECT, INSERT ON notificaciones.envios_push TO brisa_app;
    GRANT UPDATE (estado, intentos, proximo_intento_en, causa, ultimo_error, entregado_en)
      ON notificaciones.envios_push TO brisa_app;
  END IF;
END
$$;
