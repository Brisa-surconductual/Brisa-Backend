-- RF-59 v2.3: la señal RACHA_EN_PAUSA solo se registra para la serie de ausencias
-- vigente (con racha > 0) y no se duplica cuando un dato tardío reclasifica el
-- día de una señal ya emitida. El estado EN_PAUSA se da solo tras una ausencia.
-- Las rachas se recalculan con la regla nueva en el siguiente evento de cada
-- participante; las señales ya emitidas no cambian.
UPDATE seguimiento.reglas_calculo SET vigente = false
 WHERE version_regla = 'RF-59_v2.2';

INSERT INTO seguimiento.reglas_calculo (version_regla, indicador) VALUES
    ('RF-59_v2.3', 'RACHA');
