-- RF-156: primera versión del banco de palabras de la nube del diario (RF-49).
-- Psicología entregó frases; el equipo redujo cada una a una sola palabra con el
-- mismo propósito. Sin peso: no lo definieron, así que el tamaño es libre en el
-- frontend. El documento titula dos categorías de otra forma: «Consumo y
-- autocompasión» y «Reconexión y continuidad».
BEGIN;

INSERT INTO diario.versiones_catalogo (tipo_catalogo, version, descripcion_cambio, referencia_validacion)
VALUES ('BANCO_PALABRAS', 1, 'Versión inicial del banco de palabras',
        'Adaptado a una palabra por término desde «Categorias_y_palabras_UP_App.docx» (psicología, 2026-12-08)');

INSERT INTO diario.banco_palabras (version_banco, categoria, palabra) VALUES
  (1, 'MANEJO_RECAIDAS_AUTOCOMPASION', 'Comprensión'),
  (1, 'MANEJO_RECAIDAS_AUTOCOMPASION', 'Autocompasión'),
  (1, 'MANEJO_RECAIDAS_AUTOCOMPASION', 'Aceptación'),
  (1, 'MANEJO_RECAIDAS_AUTOCOMPASION', 'Sentimientos'),
  (1, 'MANEJO_RECAIDAS_AUTOCOMPASION', 'Desencadenante'),
  (1, 'MANEJO_RECAIDAS_AUTOCOMPASION', 'Necesidad'),
  (1, 'MANEJO_RECAIDAS_AUTOCOMPASION', 'Pensamiento'),
  (1, 'MANEJO_RECAIDAS_AUTOCOMPASION', 'Impulso'),
  (1, 'MANEJO_RECAIDAS_AUTOCOMPASION', 'Evitación'),
  (1, 'MANEJO_RECAIDAS_AUTOCOMPASION', 'Antecedente'),
  (1, 'MANEJO_RECAIDAS_AUTOCOMPASION', 'Alternativa'),
  (1, 'MANEJO_RECAIDAS_AUTOCOMPASION', 'Aprendizaje'),
  (1, 'MANEJO_RECAIDAS_AUTOCOMPASION', 'Paciencia'),
  (1, 'MANEJO_RECAIDAS_AUTOCOMPASION', 'Avanzar'),

  (1, 'REFLEXION_APRENDIZAJES', 'Emoción'),
  (1, 'REFLEXION_APRENDIZAJES', 'Pensamiento'),
  (1, 'REFLEXION_APRENDIZAJES', 'Sensación'),
  (1, 'REFLEXION_APRENDIZAJES', 'Patrón'),
  (1, 'REFLEXION_APRENDIZAJES', 'Perspectiva'),
  (1, 'REFLEXION_APRENDIZAJES', 'Comprensión'),
  (1, 'REFLEXION_APRENDIZAJES', 'Hábito'),
  (1, 'REFLEXION_APRENDIZAJES', 'Conducta'),
  (1, 'REFLEXION_APRENDIZAJES', 'Cambio'),
  (1, 'REFLEXION_APRENDIZAJES', 'Alternativa'),
  (1, 'REFLEXION_APRENDIZAJES', 'Aprendizaje'),
  (1, 'REFLEXION_APRENDIZAJES', 'Descubrimiento'),
  (1, 'REFLEXION_APRENDIZAJES', 'Observación'),
  (1, 'REFLEXION_APRENDIZAJES', 'Flexibilidad'),

  (1, 'METAS_MOTIVACION', 'Valores'),
  (1, 'METAS_MOTIVACION', 'Propósito'),
  (1, 'METAS_MOTIVACION', 'Cambio'),
  (1, 'METAS_MOTIVACION', 'Meta'),
  (1, 'METAS_MOTIVACION', 'Progreso'),
  (1, 'METAS_MOTIVACION', 'Posibilidad'),
  (1, 'METAS_MOTIVACION', 'Compromiso'),
  (1, 'METAS_MOTIVACION', 'Futuro'),
  (1, 'METAS_MOTIVACION', 'Libertad'),
  (1, 'METAS_MOTIVACION', 'Bienestar'),
  (1, 'METAS_MOTIVACION', 'Confianza'),
  (1, 'METAS_MOTIVACION', 'Acción'),
  (1, 'METAS_MOTIVACION', 'Avances'),
  (1, 'METAS_MOTIVACION', 'Constancia'),

  (1, 'RECONEXION_BENEFICIOS', 'Presente'),
  (1, 'RECONEXION_BENEFICIOS', 'Retomar'),
  (1, 'RECONEXION_BENEFICIOS', 'Continuidad'),
  (1, 'RECONEXION_BENEFICIOS', 'Aprendizajes'),
  (1, 'RECONEXION_BENEFICIOS', 'Logros'),
  (1, 'RECONEXION_BENEFICIOS', 'Razones'),
  (1, 'RECONEXION_BENEFICIOS', 'Fortalezas'),
  (1, 'RECONEXION_BENEFICIOS', 'Bienestar'),
  (1, 'RECONEXION_BENEFICIOS', 'Oportunidad'),
  (1, 'RECONEXION_BENEFICIOS', 'Reintentar'),
  (1, 'RECONEXION_BENEFICIOS', 'Cuidado'),
  (1, 'RECONEXION_BENEFICIOS', 'Elección'),
  (1, 'RECONEXION_BENEFICIOS', 'Pausa'),
  (1, 'RECONEXION_BENEFICIOS', 'Perseverancia');

-- Mapeo evento → categoría de RF-49.
SELECT diario.cargar_mapeo_por_defecto(1);
SELECT diario.activar_version_catalogo('BANCO_PALABRAS', 1);

COMMIT;
