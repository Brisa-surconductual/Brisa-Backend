BEGIN;

INSERT INTO notificaciones.catalogo_evento(evento,tipo,destinatario,descripcion) VALUES
 ('LOGRO_CONDUCTUAL','MOTIVACIONAL','ESTUDIANTE','Logro conductual alcanzado.'),
 ('INICIO_UNIDAD_TEMPORAL','ACOMPANAMIENTO_EMOCIONAL','ESTUDIANTE','Inicio de unidad temporal.'),
 ('CRAVING_ELEVADO','PREVENCION_RECAIDA','ESTUDIANTE','Episodio de craving identificado por M05.'),
 ('RACHA_EN_PAUSA','RACHA_EN_PAUSA','ESTUDIANTE','Señal de racha en pausa.'),
 ('CELEBRACION_NARRATIVA','CELEBRACION_LOGRO','ESTUDIANTE','Logro narrativo alcanzado.')
 ON CONFLICT (evento) DO NOTHING;

-- RF-97: configuración consultada en cada nuevo evento, sin reiniciar.
CREATE TABLE notificaciones.vigencias_mensaje (
 tipo notificaciones.tipo_mensaje_enum PRIMARY KEY,
 horas integer NOT NULL CHECK (horas BETWEEN 1 AND 24)
);
INSERT INTO notificaciones.vigencias_mensaje VALUES
 ('RECORDATORIO_USO',6),('PREVENCION_RECAIDA',4),('MOTIVACIONAL',24),
 ('ACOMPANAMIENTO_EMOCIONAL',24),('RACHA_EN_PAUSA',12),('CELEBRACION_LOGRO',24);

CREATE TABLE notificaciones.motor_envios (
 id_notificacion uuid PRIMARY KEY REFERENCES notificaciones.historial(id_notificacion) ON DELETE CASCADE,
 id_usuario uuid NOT NULL REFERENCES usuario.usuarios(id_usuario) ON DELETE CASCADE,
 ocurrido_en timestamptz NOT NULL,
 expira_en timestamptz NOT NULL,
 creado_en timestamptz NOT NULL DEFAULT clock_timestamp(),
 proximo_intento_en timestamptz NOT NULL DEFAULT clock_timestamp(),
 reservado_en timestamptz,
 prioridad smallint NOT NULL CHECK (prioridad BETWEEN 1 AND 6)
);
CREATE INDEX ix_motor_envios_usuario_listos ON notificaciones.motor_envios(id_usuario,proximo_intento_en,prioridad,creado_en);
CREATE INDEX ix_motor_envios_listos ON notificaciones.motor_envios(proximo_intento_en,prioridad);
CREATE INDEX ix_motor_envios_expira ON notificaciones.motor_envios(expira_en);

-- Una sola reserva de procesamiento por usuario, incluso con varios workers.
CREATE TABLE notificaciones.motor_reclamos (
 id_usuario uuid PRIMARY KEY REFERENCES usuario.usuarios(id_usuario) ON DELETE CASCADE,
 token uuid NOT NULL,
 hasta timestamptz NOT NULL
);

-- RF-95 actualizado: un evento aplazado aún no tiene contenido. Una vez
-- seleccionado, el texto y el id del mensaje se fijan definitivamente.
ALTER TABLE notificaciones.historial DROP CONSTRAINT ck_historial_texto;
ALTER TABLE notificaciones.historial ADD CONSTRAINT ck_historial_texto CHECK (
 btrim(texto) <> '' OR (texto = '' AND id_mensaje IS NULL AND rol_destinatario = 'ESTUDIANTE'
   AND estado_entrega IN ('PENDIENTE','NO_ENVIADA','CANCELADA','EXPIRADA','FALLIDA'))
);

CREATE OR REPLACE FUNCTION notificaciones.fn_historial_validar_cambio()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.id_notificacion IS DISTINCT FROM OLD.id_notificacion
    OR NEW.id_usuario IS DISTINCT FROM OLD.id_usuario
    OR NEW.rol_destinatario IS DISTINCT FROM OLD.rol_destinatario
    OR NEW.tipo_mensaje IS DISTINCT FROM OLD.tipo_mensaje
    OR NEW.evento IS DISTINCT FROM OLD.evento
    OR NEW.id_evento IS DISTINCT FROM OLD.id_evento
    OR NEW.destino IS DISTINCT FROM OLD.destino
    OR NEW.canal IS DISTINCT FROM OLD.canal
    OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
   RAISE EXCEPTION 'Los datos de origen de una notificación no se modifican' USING ERRCODE='NT409';
 END IF;
 IF NEW.id_mensaje IS DISTINCT FROM OLD.id_mensaje OR NEW.texto IS DISTINCT FROM OLD.texto THEN
   IF NOT (OLD.rol_destinatario='ESTUDIANTE' AND OLD.estado_entrega='PENDIENTE'
     AND NEW.estado_entrega='PENDIENTE' AND OLD.id_mensaje IS NULL AND OLD.texto=''
     AND NEW.id_mensaje IS NOT NULL AND btrim(NEW.texto) <> ''
     AND EXISTS (SELECT 1 FROM notificaciones.mensajes_notificacion m
        WHERE m.id_mensaje=NEW.id_mensaje AND m.tipo::text=OLD.tipo_mensaje::text)) THEN
     RAISE EXCEPTION 'El contenido se selecciona una sola vez' USING ERRCODE='NT409';
   END IF;
 END IF;
 IF NEW.estado_entrega IS DISTINCT FROM OLD.estado_entrega AND NOT (
    (OLD.estado_entrega='GENERADA' AND NEW.estado_entrega IN ('PENDIENTE','NO_ENVIADA','CANCELADA')) OR
    (OLD.estado_entrega='PENDIENTE' AND NEW.estado_entrega IN ('ENTREGADA','FALLIDA','EXPIRADA','NO_ENVIADA','CANCELADA'))
 ) THEN RAISE EXCEPTION 'Cambio de estado no válido: % a %',OLD.estado_entrega,NEW.estado_entrega USING ERRCODE='NT409'; END IF;
 IF OLD.estado_entrega NOT IN ('GENERADA','PENDIENTE') AND
    (NEW.causa IS DISTINCT FROM OLD.causa OR NEW.entregado_en IS DISTINCT FROM OLD.entregado_en) THEN
   RAISE EXCEPTION 'La causa y la entrega no cambian en un estado final' USING ERRCODE='NT409';
 END IF;
 IF (OLD.tipo_interaccion IS NOT NULL OR OLD.interaccion_en IS NOT NULL) AND
    (NEW.tipo_interaccion IS DISTINCT FROM OLD.tipo_interaccion OR NEW.interaccion_en IS DISTINCT FROM OLD.interaccion_en) THEN
   RAISE EXCEPTION 'La interacción se guarda una sola vez' USING ERRCODE='NT409';
 END IF;
 IF OLD.leida_en IS NOT NULL AND NEW.leida_en IS DISTINCT FROM OLD.leida_en THEN
   RAISE EXCEPTION 'leida_en se guarda una sola vez' USING ERRCODE='NT409';
 END IF;
 RETURN NEW;
END $$;

-- Proyección mínima para M07: solo estado de cuenta, graduación y SOS.
CREATE FUNCTION notificaciones.fn_estado_destinatario_motor(p_usuario uuid)
RETURNS TABLE(activo boolean, es_estudiante boolean, graduado boolean, sos_activo boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
 SELECT u.estado_cuenta='ACTIVA' AND u.estado_registro='REGISTRO_COMPLETO',
        u.rol='ESTUDIANTE',
        EXISTS(SELECT 1 FROM gamificacion.perfil_narrativo g WHERE g.id_usuario=u.id_usuario AND g.estado='GRADUADO'),
        EXISTS(SELECT 1 FROM chat.intervenciones_sos s WHERE s.id_usuario=u.id_usuario
          AND s.estado='EN_CURSO' AND s.fecha_activacion + interval '60 minutes' > clock_timestamp())
 FROM usuario.usuarios u WHERE u.id_usuario=p_usuario
$$;
REVOKE ALL ON FUNCTION notificaciones.fn_estado_destinatario_motor(uuid) FROM PUBLIC;
DO $$ DECLARE r text; BEGIN
 FOREACH r IN ARRAY ARRAY['dev_backend','brisa_app','brisa_rw','dba'] LOOP
  IF EXISTS (SELECT FROM pg_roles WHERE rolname=r) THEN
   EXECUTE format('GRANT SELECT,INSERT,UPDATE ON notificaciones.motor_envios,notificaciones.motor_reclamos TO %I',r);
   EXECUTE format('GRANT DELETE ON notificaciones.motor_reclamos TO %I',r);
   EXECUTE format('GRANT SELECT ON notificaciones.vigencias_mensaje TO %I',r);
   EXECUTE format('GRANT UPDATE (id_mensaje,texto) ON notificaciones.historial TO %I',r);
   EXECUTE format('GRANT EXECUTE ON FUNCTION notificaciones.fn_estado_destinatario_motor(uuid) TO %I',r);
  END IF;
 END LOOP;
 IF EXISTS (SELECT FROM pg_roles WHERE rolname='dba') THEN
  GRANT UPDATE(horas) ON notificaciones.vigencias_mensaje TO dba;
 END IF;
END $$;
COMMIT;
