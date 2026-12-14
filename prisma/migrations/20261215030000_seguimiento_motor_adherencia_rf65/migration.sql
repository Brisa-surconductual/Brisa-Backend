BEGIN;

-- RF-56: adherencia se calcula desde cola_recalculo. Los avisos de sesiones,
-- diario y cronograma pasan a encolar en la misma transacción que los origina.
DROP TRIGGER trg_programar_adherencia_rf56 ON seguimiento.cola_recalculo;

CREATE OR REPLACE FUNCTION seguimiento.fn_programar_adherencia()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
    PERFORM seguimiento.fn_encolar_recalculo(NEW.id_usuario, TG_ARGV[0]::seguimiento.fuente_evento_enum);
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION seguimiento.fn_programar_adherencia() FROM PUBLIC;

-- Lo pendiente no se pierde: los cierres van a la agenda y el resto a la cola.
INSERT INTO seguimiento.agenda_cierres AS a (id_usuario, proximo_cierre)
SELECT id_usuario, disponible_desde FROM seguimiento.recalculos_adherencia WHERE fuente = 'CIERRE_UNIDAD'
ON CONFLICT (id_usuario) DO UPDATE SET proximo_cierre = LEAST(a.proximo_cierre, EXCLUDED.proximo_cierre);

SELECT seguimiento.fn_encolar_recalculo(id_usuario, fuente)
FROM seguimiento.recalculos_adherencia WHERE fuente <> 'CIERRE_UNIDAD';

DROP TABLE seguimiento.recalculos_adherencia;

COMMIT;
