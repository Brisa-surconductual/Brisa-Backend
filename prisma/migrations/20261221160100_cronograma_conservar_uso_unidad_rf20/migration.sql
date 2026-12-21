BEGIN;

-- Las reasignaciones sustituyen el cronograma y el inicio individual. Antes de
-- perder esa referencia, conservar las unidades alcanzadas por el participante.
CREATE FUNCTION cronograma.fn_conservar_unidades_utilizadas()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, cronograma
AS $$
DECLARE
    ahora timestamptz := clock_timestamp();
    inicio_plantilla date;
    segundos double precision;
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.id_cronograma = OLD.id_cronograma
       AND NEW.fecha_inicio_usuario = OLD.fecha_inicio_usuario THEN
        RETURN NEW;
    END IF;

    IF OLD.fecha_inicio_usuario <= ahora THEN
        SELECT MIN(fecha_inicio) INTO inicio_plantilla
        FROM cronograma.unidades_temporales
        WHERE id_cronograma = OLD.id_cronograma;

        IF inicio_plantilla IS NOT NULL THEN
            SELECT u.tiempo_efectivo_transcurrido_segundos INTO segundos
            FROM cronograma.fn_ubicacion_temporal_usuario(OLD.id_usuario, ahora) AS u;

            UPDATE cronograma.unidades_temporales
            SET utilizada_por_usuarios = true
            WHERE id_cronograma = OLD.id_cronograma
              AND NOT utilizada_por_usuarios
              AND (fecha_inicio - inicio_plantilla) * 86400 <= segundos;
        END IF;
    END IF;

    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION cronograma.fn_conservar_unidades_utilizadas() FROM PUBLIC;

CREATE TRIGGER trg_conservar_unidades_utilizadas
BEFORE UPDATE OF id_cronograma, fecha_inicio_usuario OR DELETE ON cronograma.cronogramas_usuario
FOR EACH ROW EXECUTE FUNCTION cronograma.fn_conservar_unidades_utilizadas();

-- La ruta de edición lee la unidad completa, bloquea su fila y actualiza la
-- marca con su fecha de modificación. Los roles de aplicación ya leen la
-- ubicación individual mediante la función de M04.
DO $$
DECLARE rol text;
BEGIN
    FOREACH rol IN ARRAY ARRAY['dev_backend', 'brisa_app', 'brisa_rw', 'dba'] LOOP
        IF EXISTS (SELECT FROM pg_roles WHERE rolname = rol) THEN
            EXECUTE format('GRANT SELECT ON cronograma.unidades_temporales TO %I', rol);
            EXECUTE format('GRANT UPDATE (fecha_actualizacion) ON cronograma.unidades_temporales TO %I', rol);
        END IF;
    END LOOP;
END;
$$;

COMMIT;
