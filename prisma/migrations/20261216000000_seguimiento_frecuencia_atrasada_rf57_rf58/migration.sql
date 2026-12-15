-- La frecuencia respondida con la unidad de su pregunta ya terminada deja de
-- contar en RF-57 y RF-58. Las frecuencias se recalculan con la regla nueva en
-- el siguiente evento de cada participante; las tendencias definitivas no cambian.
UPDATE seguimiento.reglas_calculo SET vigente = false
 WHERE version_regla IN ('RF-57_v1.2', 'RF-58_v2.0');

INSERT INTO seguimiento.reglas_calculo (version_regla, indicador) VALUES
    ('RF-57_v1.3', 'FRECUENCIA_CONSUMO'),
    ('RF-58_v2.1', 'TENDENCIA_CONSUMO');
