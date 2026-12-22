BEGIN;

-- RF-161: M03 publica exclusivamente el estado y el momento de inicio.
CREATE FUNCTION chat.fn_estado_sos_notificaciones(p_usuario uuid)
RETURNS TABLE(en_curso boolean, iniciada_en timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT s.fecha_activacion IS NOT NULL, s.fecha_activacion
  FROM (SELECT 1) AS consulta
  LEFT JOIN LATERAL (
    SELECT fecha_activacion FROM chat.intervenciones_sos
    WHERE id_usuario=p_usuario AND estado='EN_CURSO'
    LIMIT 1
  ) AS s ON true
$$;

-- El máximo forma parte de los parámetros globales de notificaciones.
ALTER TABLE notificaciones.parametros_notificacion DROP CONSTRAINT ck_parametros_notificacion_tipo;
ALTER TABLE notificaciones.parametros_notificacion ADD CONSTRAINT ck_parametros_notificacion_tipo
  CHECK (tipo IN ('LIMITE_DIARIO','INTERVALO_MINIMO','FRANJAS_HORARIAS','BLOQUEO_SOS_MAXIMO'));
ALTER TABLE notificaciones.parametros_notificacion ADD CONSTRAINT ck_parametros_bloqueo_sos
  CHECK (CASE WHEN tipo='BLOQUEO_SOS_MAXIMO' THEN
    CASE WHEN jsonb_typeof(valor)='object' AND valor ? 'minutos'
      AND jsonb_typeof(valor->'minutos')='number' THEN
      (valor->>'minutos')::numeric BETWEEN 1 AND 60
      AND trunc((valor->>'minutos')::numeric)=(valor->>'minutos')::numeric
      AND valor=jsonb_build_object('minutos',valor->'minutos')
    ELSE false END
  ELSE true END);
INSERT INTO notificaciones.parametros_notificacion(tipo,valor)
VALUES ('BLOQUEO_SOS_MAXIMO','{"minutos":60}');

-- La proyección de usuarios del motor ya no necesita consultar el chat.
CREATE FUNCTION notificaciones.fn_estado_usuario_motor(p_usuario uuid)
RETURNS TABLE(activo boolean, es_estudiante boolean, graduado boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT u.estado_cuenta='ACTIVA' AND u.estado_registro='REGISTRO_COMPLETO',
         u.rol='ESTUDIANTE', notificaciones.fn_usuario_silenciado(u.id_usuario)
  FROM usuario.usuarios u WHERE u.id_usuario=p_usuario
$$;

-- Compatibilidad con una versión anterior del motor durante el despliegue.
CREATE OR REPLACE FUNCTION notificaciones.fn_estado_destinatario_motor(p_usuario uuid)
RETURNS TABLE(activo boolean, es_estudiante boolean, graduado boolean, sos_activo boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT u.activo,u.es_estudiante,u.graduado,
         s.en_curso AND s.iniciada_en + interval '60 minutes' > clock_timestamp()
  FROM notificaciones.fn_estado_usuario_motor(p_usuario) u
  CROSS JOIN chat.fn_estado_sos_notificaciones(p_usuario) s
$$;

REVOKE ALL ON FUNCTION chat.fn_estado_sos_notificaciones(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION notificaciones.fn_estado_usuario_motor(uuid) FROM PUBLIC;
DO $$ DECLARE r text; BEGIN
  FOREACH r IN ARRAY ARRAY['dev_backend','brisa_app','brisa_rw','dba'] LOOP
    IF EXISTS (SELECT FROM pg_roles WHERE rolname=r) THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION chat.fn_estado_sos_notificaciones(uuid), notificaciones.fn_estado_usuario_motor(uuid) TO %I',r);
    END IF;
  END LOOP;
END $$;
COMMIT;
