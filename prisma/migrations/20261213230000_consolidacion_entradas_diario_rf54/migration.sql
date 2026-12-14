BEGIN;

-- RF-54: M-05 lleva su propio control de lo que falta consolidar. No usa
-- procesado_en/intentos de diario.eventos_entrada, que son del cálculo de
-- métricas de M-02 (y disparan la adherencia).
CREATE TABLE seguimiento.consolidaciones_diario_pendientes (
    id_entrada uuid PRIMARY KEY REFERENCES diario.entradas (id_entrada) ON DELETE CASCADE,
    id_usuario uuid NOT NULL,
    intentos integer NOT NULL DEFAULT 0 CHECK (intentos >= 0),
    ultimo_error text,
    proximo_intento timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_consolidaciones_diario_pendientes_intento
    ON seguimiento.consolidaciones_diario_pendientes (proximo_intento, id_entrada);

-- SECURITY DEFINER: quien registra la entrada no necesita permisos sobre M-05.
CREATE FUNCTION seguimiento.fn_anotar_entrada_diario_pendiente() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
    INSERT INTO seguimiento.consolidaciones_diario_pendientes (id_entrada, id_usuario)
    VALUES (NEW.id_entrada, NEW.id_usuario)
    ON CONFLICT (id_entrada) DO NOTHING;
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION seguimiento.fn_anotar_entrada_diario_pendiente() FROM PUBLIC;

CREATE TRIGGER trg_evento_entrada_consolidar AFTER INSERT ON diario.eventos_entrada
    FOR EACH ROW EXECUTE FUNCTION seguimiento.fn_anotar_entrada_diario_pendiente();

-- Entradas registradas antes de esta migración.
INSERT INTO seguimiento.consolidaciones_diario_pendientes (id_entrada, id_usuario)
SELECT e.id_entrada, e.id_usuario
  FROM diario.entradas e
 WHERE e.id_usuario IS NOT NULL
   AND NOT e.anonimizada
   AND NOT EXISTS (SELECT 1 FROM seguimiento.entradas_diario c WHERE c.id_entrada = e.id_entrada)
ON CONFLICT (id_entrada) DO NOTHING;

-- RF-157 (anonimización y supresión total): además de la copia, se eliminan las
-- alertas nacidas del diario (usuario + nivel + fecha permitirían identificar
-- la entrada anonimizada). Las del chat y del SOS se conservan.

-- El episodio sigue siendo inmutable: solo se borra en cascada desde el usuario
-- o cuando su entrada del diario dejó de existir o quedó anonimizada.
CREATE FUNCTION seguimiento.fn_proteger_borrado_episodio() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM usuario.usuarios WHERE id_usuario = OLD.id_usuario)
       OR (OLD.origen = 'DIARIO' AND NOT EXISTS (
               SELECT 1 FROM diario.entradas
                WHERE id_entrada = OLD.id_registro_origen AND NOT anonimizada)) THEN
        RETURN OLD;
    END IF;
    RAISE EXCEPTION 'REGISTRO_INMUTABLE' USING ERRCODE = 'SG403',
        DETAIL = 'un episodio de craving solo se borra al suprimir su origen';
END;
$$;

DROP TRIGGER trg_episodios_craving_borrado ON seguimiento.episodios_craving;
CREATE TRIGGER trg_episodios_craving_borrado BEFORE DELETE ON seguimiento.episodios_craving
    FOR EACH ROW EXECUTE FUNCTION seguimiento.fn_proteger_borrado_episodio();

CREATE FUNCTION seguimiento.fn_propagar_supresion_diario() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
    DELETE FROM seguimiento.consolidaciones_diario_pendientes WHERE id_entrada = OLD.id_entrada;
    DELETE FROM seguimiento.episodios_craving
     WHERE id_registro_origen = OLD.id_entrada AND origen = 'DIARIO';
    -- RF-56. Sin id de entrada: la cola no debe relacionarla con la persona.
    -- Si el borrado viene de eliminar la cuenta, ya no hay qué recalcular.
    IF EXISTS (SELECT 1 FROM usuario.usuarios WHERE id_usuario = OLD.id_usuario) THEN
        PERFORM seguimiento.fn_encolar_recalculo(OLD.id_usuario, 'NUEVA_ENTRADA_DIARIO');
    END IF;
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION seguimiento.fn_proteger_borrado_episodio() FROM PUBLIC;
REVOKE ALL ON FUNCTION seguimiento.fn_propagar_supresion_diario() FROM PUBLIC;

CREATE TRIGGER trg_entradas_seguimiento_suprimir AFTER DELETE ON diario.entradas
    FOR EACH ROW
    WHEN (OLD.id_usuario IS NOT NULL)
    EXECUTE FUNCTION seguimiento.fn_propagar_supresion_diario();

CREATE TRIGGER trg_entradas_seguimiento_desvincular AFTER UPDATE OF id_usuario ON diario.entradas
    FOR EACH ROW
    WHEN (NEW.anonimizada AND NOT OLD.anonimizada)
    EXECUTE FUNCTION seguimiento.fn_propagar_supresion_diario();

DO $$
DECLARE v_rol text;
BEGIN
    FOREACH v_rol IN ARRAY ARRAY['dev_backend', 'brisa_app', 'brisa_rw', 'dba'] LOOP
        IF EXISTS (SELECT FROM pg_roles WHERE rolname = v_rol) THEN
            EXECUTE format('GRANT SELECT, INSERT, UPDATE (intentos, ultimo_error, proximo_intento), DELETE
                ON seguimiento.consolidaciones_diario_pendientes TO %I', v_rol);
        END IF;
    END LOOP;
END;
$$;

COMMIT;
