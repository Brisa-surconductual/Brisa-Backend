BEGIN;

ALTER TABLE cronograma.unidades_temporales
    ADD COLUMN tiene_historia boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN cronograma.unidades_temporales.tiene_historia IS
    'RF-09/RF-20: marca administrativa para asociar una historia en M06; no indica publicación.';

DO $$
DECLARE rol text;
BEGIN
    FOREACH rol IN ARRAY ARRAY['dev_backend', 'brisa_app', 'brisa_rw', 'dba'] LOOP
        IF EXISTS (SELECT FROM pg_roles WHERE rolname = rol) THEN
            EXECUTE format(
                'GRANT SELECT (tiene_historia), INSERT (tiene_historia), UPDATE (tiene_historia) ON cronograma.unidades_temporales TO %I', rol
            );
        END IF;
    END LOOP;
END;
$$;

COMMIT;
