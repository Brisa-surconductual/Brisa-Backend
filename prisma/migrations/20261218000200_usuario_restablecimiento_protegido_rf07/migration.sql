BEGIN;

ALTER TABLE usuario.solicitudes_recuperacion
    ADD COLUMN intentos_fallidos integer NOT NULL DEFAULT 0,
    ADD CONSTRAINT ck_recuperacion_intentos_fallidos
        CHECK (intentos_fallidos BETWEEN 0 AND 5);

DO $$
DECLARE rol text;
BEGIN
    FOREACH rol IN ARRAY ARRAY['dev_backend', 'brisa_app', 'brisa_rw', 'dba'] LOOP
        IF EXISTS (SELECT FROM pg_roles WHERE rolname = rol) THEN
            EXECUTE format('GRANT UPDATE (intentos_fallidos) ON usuario.solicitudes_recuperacion TO %I', rol);
            EXECUTE format('GRANT UPDATE (contrasena_hash, fecha_actualizacion) ON usuario.usuarios TO %I', rol);
        END IF;
    END LOOP;
END;
$$;

COMMIT;
