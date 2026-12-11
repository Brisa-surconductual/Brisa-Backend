-- BRISA · Modalidad de acceso individual (RF-03, RF-04, RF-145, RF-123).
-- Modalidad global ABIERTA (inicial) o POR_PERMISO; solo la cambia el
-- COORDINADOR_PSI y todo cambio queda en la bitácora.

CREATE TYPE "administrativo"."modalidad_acceso_individual_enum" AS ENUM ('ABIERTA', 'POR_PERMISO');

ALTER TYPE "administrativo"."accion_admin_enum" ADD VALUE IF NOT EXISTS 'CAMBIO_MODALIDAD_ACCESO';

-- Una sola fila: la clave es fija. Es UUID porque fn_exigir_bitacora la compara
-- con bitacora_auditoria.id_recurso.
CREATE TABLE "administrativo"."configuracion_acceso_individual" (
  "id_configuracion" UUID NOT NULL DEFAULT '00000000-0000-4000-8000-000000000004',
  "modalidad" "administrativo"."modalidad_acceso_individual_enum" NOT NULL,
  "actualizado_por" UUID,
  "fecha_actualizacion" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "configuracion_acceso_individual_pkey" PRIMARY KEY ("id_configuracion"),
  CONSTRAINT "ck_configuracion_acceso_individual_unica"
    CHECK ("id_configuracion" = '00000000-0000-4000-8000-000000000004'),
  CONSTRAINT "configuracion_acceso_individual_actualizado_por_fkey"
    FOREIGN KEY ("actualizado_por") REFERENCES "usuario"."usuarios"("id_usuario")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

-- Va antes de los triggers: la fila inicial no tiene actor que auditar.
INSERT INTO "administrativo"."configuracion_acceso_individual" ("modalidad") VALUES ('ABIERTA');

CREATE TRIGGER trg_configuracion_acceso_rol BEFORE INSERT OR UPDATE ON administrativo.configuracion_acceso_individual
  FOR EACH ROW EXECUTE FUNCTION administrativo.fn_exigir_rol('actualizado_por', 'COORDINADOR_PSI');

CREATE CONSTRAINT TRIGGER trg_configuracion_acceso_exige_bitacora AFTER INSERT OR UPDATE ON administrativo.configuracion_acceso_individual
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  EXECUTE FUNCTION administrativo.fn_exigir_bitacora('id_configuracion', 'CAMBIO_MODALIDAD_ACCESO');

CREATE TRIGGER trg_configuracion_acceso_no_delete BEFORE DELETE ON administrativo.configuracion_acceso_individual
  FOR EACH ROW EXECUTE FUNCTION administrativo.fn_bloquear_mutacion();

DO $$
DECLARE v_rol text;
BEGIN
  FOREACH v_rol IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = v_rol) THEN
      EXECUTE format('REVOKE ALL ON administrativo.configuracion_acceso_individual FROM %I', v_rol);
    END IF;
  END LOOP;
  FOREACH v_rol IN ARRAY ARRAY['dev_backend', 'brisa_rw'] LOOP
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = v_rol) THEN
      EXECUTE format('GRANT SELECT, UPDATE ON administrativo.configuracion_acceso_individual TO %I', v_rol);
    END IF;
  END LOOP;
END $$;
