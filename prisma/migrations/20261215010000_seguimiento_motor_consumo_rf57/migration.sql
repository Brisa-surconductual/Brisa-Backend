BEGIN;

-- RF-56: el motor consume cola_recalculo; desaparece la cola propia de consumo.
DROP TRIGGER trg_programar_recalculo_consumo ON seguimiento.cola_recalculo;
DROP FUNCTION seguimiento.fn_programar_recalculo_consumo();

-- Las citas de cierre de unidad pendientes pasan a la agenda común. Los eventos
-- aún sin calcular siguen en cola_recalculo y los toma el motor.
INSERT INTO seguimiento.agenda_cierres AS a (id_usuario, proximo_cierre)
SELECT id_usuario, disponible_desde FROM seguimiento.recalculos_consumo WHERE fuente = 'CIERRE_UNIDAD'
ON CONFLICT (id_usuario) DO UPDATE SET proximo_cierre = LEAST(a.proximo_cierre, EXCLUDED.proximo_cierre);

DROP TABLE seguimiento.recalculos_consumo;

COMMIT;
