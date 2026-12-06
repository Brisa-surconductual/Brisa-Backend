-- =============================================================================
-- BRISA · Feedback de demos del equipo de psicología (TEMPORAL)
-- Motivo: durante la entrega de los demos el equipo de psicología envía
--   observaciones de usabilidad y de lógica de negocio desde la propia app.
-- NO es parte del producto final ni de ningún módulo (M-1..M-8):
--   - vive en su propio esquema `demo`, fuera de los esquemas que introspecta
--     `prisma-generate-schema.yml`, así que no aparece en schema.prisma;
--   - es una tabla plana, sin claves foráneas ni datos de participantes.
-- Para retirarlo: una migración con `DROP SCHEMA demo CASCADE;`.
-- =============================================================================

BEGIN;

CREATE SCHEMA IF NOT EXISTS demo;

CREATE TABLE IF NOT EXISTS demo.feedback_demo (
    id_feedback  uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
    modulo       varchar(80)  NOT NULL,
    ruta         varchar(300) NOT NULL,
    satisfaccion smallint     NOT NULL CHECK (satisfaccion BETWEEN 1 AND 10),
    accion       varchar(120),
    comentario   varchar(2000),
    fecha_creacion timestamptz NOT NULL DEFAULT now(),
    -- Regla del formulario: además de la calificación, una acción o un texto.
    CONSTRAINT feedback_demo_accion_o_comentario
        CHECK (accion IS NOT NULL OR comentario IS NOT NULL)
);

COMMENT ON TABLE demo.feedback_demo IS
    'Feedback temporal de los demos (equipo de psicología). No es parte del producto final.';

DO $$
BEGIN
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON SCHEMA demo FROM anon;
        REVOKE ALL ON demo.feedback_demo FROM anon;
    END IF;
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL ON SCHEMA demo FROM authenticated;
        REVOKE ALL ON demo.feedback_demo FROM authenticated;
    END IF;
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'brisa_rw') THEN
        GRANT USAGE ON SCHEMA demo TO brisa_rw;
        GRANT SELECT, INSERT ON demo.feedback_demo TO brisa_rw;
    END IF;
END;
$$;

COMMIT;
