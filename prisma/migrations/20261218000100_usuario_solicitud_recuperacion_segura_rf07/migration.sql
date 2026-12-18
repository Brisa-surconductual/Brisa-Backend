BEGIN;

-- Conserva el historial para las cuotas y deja un solo código vigente por correo.
UPDATE usuario.solicitudes_recuperacion
SET estado_codigo = 'EXPIRADO'
WHERE estado_codigo = 'ACTIVO' AND fecha_expiracion <= clock_timestamp();

WITH ordenadas AS (
    SELECT id_solicitud, row_number() OVER (
        PARTITION BY lower(btrim(correo_electronico))
        ORDER BY fecha_solicitud DESC, id_solicitud DESC
    ) AS posicion
    FROM usuario.solicitudes_recuperacion
    WHERE estado_codigo = 'ACTIVO' AND codigo_hash IS NOT NULL
)
UPDATE usuario.solicitudes_recuperacion s
SET estado_codigo = 'EXPIRADO'
FROM ordenadas o WHERE o.id_solicitud = s.id_solicitud AND o.posicion > 1;

CREATE UNIQUE INDEX uq_recuperacion_codigo_activo_correo
ON usuario.solicitudes_recuperacion (lower(btrim(correo_electronico)))
WHERE estado_codigo = 'ACTIVO' AND codigo_hash IS NOT NULL;

CREATE INDEX ix_recuperacion_correo_fecha
ON usuario.solicitudes_recuperacion (lower(btrim(correo_electronico)), fecha_solicitud);

DO $$
DECLARE rol text;
BEGIN
    FOREACH rol IN ARRAY ARRAY['dev_backend', 'brisa_app', 'brisa_rw', 'dba'] LOOP
        IF EXISTS (SELECT FROM pg_roles WHERE rolname = rol) THEN
            EXECUTE format('GRANT USAGE ON SCHEMA usuario TO %I', rol);
            EXECUTE format('GRANT SELECT, INSERT ON usuario.solicitudes_recuperacion TO %I', rol);
            EXECUTE format('GRANT UPDATE (estado_codigo) ON usuario.solicitudes_recuperacion TO %I', rol);
            -- FOR SHARE exige UPDATE en al menos una columna.
            EXECUTE format('GRANT SELECT (id_usuario, correo_electronico, estado_cuenta, fecha_registro), UPDATE (estado_cuenta) ON usuario.usuarios TO %I', rol);
        END IF;
    END LOOP;
END;
$$;

COMMIT;
