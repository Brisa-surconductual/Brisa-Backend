BEGIN;

CREATE TABLE usuario.intentos_autenticacion (
    clave_hash text PRIMARY KEY CHECK (clave_hash ~ '^[0-9a-f]{64}$'),
    tipo text NOT NULL CHECK (tipo IN ('CORREO', 'IP')),
    fallos integer NOT NULL CHECK (fallos > 0),
    inicio_ventana timestamptz NOT NULL,
    pausa_hasta timestamptz,
    CONSTRAINT ck_intentos_autenticacion_pausa CHECK (
        pausa_hasta IS NULL OR (tipo = 'CORREO' AND pausa_hasta > inicio_ventana)
    )
);

CREATE INDEX idx_intentos_autenticacion_inicio_ventana
    ON usuario.intentos_autenticacion (inicio_ventana);

REVOKE ALL ON usuario.intentos_autenticacion FROM PUBLIC;

DO $$
DECLARE rol text;
BEGIN
    FOREACH rol IN ARRAY ARRAY['dev_backend', 'brisa_app', 'brisa_rw', 'dba'] LOOP
        IF EXISTS (SELECT FROM pg_roles WHERE rolname = rol) THEN
            EXECUTE format('GRANT USAGE ON SCHEMA usuario TO %I', rol);
            EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON usuario.intentos_autenticacion TO %I', rol);
        END IF;
    END LOOP;
END;
$$;

COMMIT;
