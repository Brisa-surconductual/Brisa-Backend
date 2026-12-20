-- Migración: notificaciones_mensajes_voz_brisa_rf84_rf85
-- Descripción: solo datos. Amplía los términos restringidos (RF-85) y crea un
--   mensaje activo y provisional por tipo y momento (RF-84 y RF-86).
--   No borra ni reordena nada: la lista y el banco ya se editan desde la app.

-- Prisma no abre una transacción por archivo: sin BEGIN, cada sentencia se
-- confirma sola y el candado se soltaría de inmediato.
BEGIN;

-- Mismo orden que la aplicación: primero la lista y luego los mensajes. Así no
-- se activa ni se reemplaza nada mientras se escribe la semilla.
SELECT unica FROM notificaciones.configuracion_terminos FOR UPDATE;

-- La columna normalizado repite lo que produce normalizarTexto().
WITH semilla (orden, normalizado, termino) AS (
  VALUES
    -- Consumo.
    (1, 'vapeado', 'vapeado'),
    (2, 'vapeaste', 'vapeaste'),
    (3, 'vapeas', 'vapeas'),
    (4, 'consumo', 'consumo'),
    (5, 'consumos', 'consumos'),
    (6, 'consumir', 'consumir'),
    (7, 'consumes', 'consumes'),
    (8, 'consumiste', 'consumiste'),
    (9, 'consumido', 'consumido'),
    (10, 'consumiendo', 'consumiendo'),
    (11, 'fumas', 'fumas'),
    (12, 'fumaste', 'fumaste'),
    (13, 'fumado', 'fumado'),
    (14, 'sustancia', 'sustancia'),
    (15, 'sustancias', 'sustancias'),
    (16, 'adiccion', 'adicción'),
    (17, 'adicto', 'adicto'),
    (18, 'adicta', 'adicta'),
    (19, 'dependencia', 'dependencia'),
    (20, 'abstinencia', 'abstinencia'),
    -- Recaída y estado emocional.
    (21, 'recaida', 'recaída'),
    (22, 'recaidas', 'recaídas'),
    (23, 'recaer', 'recaer'),
    (24, 'recaes', 'recaes'),
    (25, 'recaiste', 'recaíste'),
    (26, 'recai', 'recaí'),
    (27, 'recaido', 'recaído'),
    (28, 'recayendo', 'recayendo'),
    (29, 'dias sin', 'días sin'),
    (30, 'dia sin', 'día sin'),
    (31, 'antojo', 'antojo'),
    (32, 'antojos', 'antojos'),
    (33, 'craving', 'craving'),
    (34, 'ansiedad', 'ansiedad'),
    (35, 'ansioso', 'ansioso'),
    (36, 'ansiosa', 'ansiosa'),
    (37, 'estres', 'estrés'),
    (38, 'estresado', 'estresado'),
    (39, 'estresada', 'estresada'),
    (40, 'triste', 'triste'),
    (41, 'tristeza', 'tristeza'),
    (42, 'depresion', 'depresión'),
    (43, 'deprimido', 'deprimido'),
    (44, 'deprimida', 'deprimida'),
    (45, 'angustia', 'angustia'),
    (46, 'estado de animo', 'estado de ánimo'),
    -- Culpa, regaño, presión y urgencia.
    (47, 'culpa', 'culpa'),
    (48, 'culpable', 'culpable'),
    (49, 'fallaste', 'fallaste'),
    (50, 'fallar', 'fallar'),
    (51, 'fracaso', 'fracaso'),
    (52, 'fracasaste', 'fracasaste'),
    (53, 'decepcion', 'decepción'),
    (54, 'decepcionaste', 'decepcionaste'),
    (55, 'debes', 'debes'),
    (56, 'deberias', 'deberías'),
    (57, 'tienes que', 'tienes que'),
    (58, 'urgente', 'urgente'),
    (59, 'urgencia', 'urgencia'),
    (60, 'ya mismo', 'ya mismo'),
    (61, 'ahora mismo', 'ahora mismo'),
    (62, 'ultima oportunidad', 'última oportunidad'),
    (63, 'no olvides', 'no olvides'),
    (64, 'no faltes', 'no faltes'),
    (65, 'no pierdas', 'no pierdas'),
    (66, 'perderas', 'perderás'),
    (67, 'abandonaste', 'abandonaste'),
    (68, 'te olvidaste', 'te olvidaste')
),
ultima AS (
  SELECT coalesce(max(posicion), 0) AS posicion
  FROM notificaciones.terminos_restringidos
)
INSERT INTO notificaciones.terminos_restringidos (normalizado, termino, posicion)
SELECT s.normalizado, s.termino,
       u.posicion + row_number() OVER (ORDER BY s.orden)
FROM semilla s
CROSS JOIN ultima u
WHERE NOT EXISTS (
  SELECT FROM notificaciones.terminos_restringidos t
  WHERE t.normalizado = s.normalizado
)
ON CONFLICT (normalizado) DO NOTHING;

-- Sin administrativo ni coordinador (base vacía) no se inserta ningún mensaje.
-- Psicología los reemplaza desde la pantalla de mensajes.
WITH autor AS (
  SELECT id_usuario
  FROM usuario.usuarios
  WHERE rol::text IN ('ADMINISTRATIVO', 'COORDINADOR_PSI')
  ORDER BY (estado_cuenta::text = 'ACTIVA') DESC, fecha_registro, id_usuario
  LIMIT 1
),
semilla (tipo, contenido) AS (
  VALUES
    ('RECORDATORIO_USO', 'Hola, soy Brisa. Cuando quieras, pasa a saludarme. Aquí estoy.'),
    ('PREVENCION_RECAIDA', 'Estoy aquí contigo. Si quieres, respiramos juntos un momento, sin prisa.'),
    ('MOTIVACIONAL', 'Me alegra acompañarte. Cada paso cuenta y vamos a tu ritmo.'),
    ('ACOMPANAMIENTO_EMOCIONAL', 'Paso a saludarte. Si quieres un rato tranquilo, aquí me tienes.'),
    ('RACHA_EN_PAUSA', 'Cuando quieras, aquí estaré. Seguimos a tu ritmo.'),
    ('CELEBRACION_LOGRO', '¡Lo lograste! Tengo algo bonito para mostrarte. Ven cuando quieras.')
)
INSERT INTO notificaciones.mensajes_notificacion
  (tipo, contenido, estado, momentos, validado_en, creado_por, actualizado_por)
SELECT s.tipo::notificaciones.tipo_mensaje_enum, s.contenido, 'ACTIVO',
       ARRAY['MANANA', 'TARDE', 'NOCHE', 'FIN_DE_SEMANA']::notificaciones.momento_entrega_enum[],
       clock_timestamp(), a.id_usuario, a.id_usuario
FROM semilla s
CROSS JOIN autor a
WHERE NOT EXISTS (
  SELECT FROM notificaciones.mensajes_notificacion m
  WHERE m.contenido = s.contenido
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT FROM usuario.usuarios
    WHERE rol::text IN ('ADMINISTRATIVO', 'COORDINADOR_PSI')
  ) THEN
    RAISE WARNING 'RF-84: no hay usuario ADMINISTRATIVO ni COORDINADOR_PSI; no se crearon los mensajes semilla. Créalos desde la pantalla de mensajes.';
  END IF;
END
$$;

COMMIT;
