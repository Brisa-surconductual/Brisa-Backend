BEGIN;

-- RF-56: los indicadores clínicos se calculan desde cola_recalculo. Los eventos
-- pendientes ya están allí, así que la cola propia se elimina sin migrar filas.
DROP TRIGGER trg_programar_recalculo_clinico ON seguimiento.cola_recalculo;
DROP FUNCTION seguimiento.fn_programar_recalculo_clinico();
DROP TABLE seguimiento.recalculos_clinicos;

COMMIT;
