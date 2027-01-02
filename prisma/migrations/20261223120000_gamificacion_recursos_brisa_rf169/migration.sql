BEGIN;

-- Asignación explícita por el responsable de cuentas. La aplicación solo consulta.
CREATE TABLE usuario.permiso_diseno_brisa (
  id_usuario uuid PRIMARY KEY REFERENCES usuario.usuarios(id_usuario) ON DELETE CASCADE,
  activo boolean NOT NULL DEFAULT true,
  otorgado_en timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON usuario.permiso_diseno_brisa FROM PUBLIC;

DO $$ DECLARE r text; BEGIN
  FOREACH r IN ARRAY ARRAY['brisa_app','dev_backend','brisa_rw','dba'] LOOP
    IF EXISTS (SELECT FROM pg_roles WHERE rolname=r) THEN
      EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON usuario.permiso_diseno_brisa FROM %I', r);
      EXECUTE format('GRANT SELECT ON usuario.permiso_diseno_brisa TO %I', r);
    END IF;
  END LOOP;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='dba') THEN
    GRANT INSERT, UPDATE(activo) ON usuario.permiso_diseno_brisa TO dba;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='brisa_app') THEN
    GRANT USAGE ON SCHEMA administrativo TO brisa_app;
    GRANT INSERT, SELECT(id_auditoria) ON administrativo.bitacora_auditoria TO brisa_app;
    GRANT EXECUTE ON FUNCTION administrativo.fn_registrar_auditoria(
      uuid,uuid,administrativo.accion_admin_enum,varchar,uuid,uuid,varchar,
      administrativo.estado_accion_enum,administrativo.severidad_auditoria_enum,jsonb,boolean
    ) TO brisa_app;
  END IF;
END $$;

-- Un borrador nunca sustituye a la versión visible. Solo las versiones que
-- llegaron a publicarse pueden restaurarse.
ALTER TABLE gamificacion.recurso_version ADD COLUMN fecha_publicacion timestamptz;
CREATE UNIQUE INDEX uq_recurso_dinamico_brisa ON gamificacion.recurso(id_etapa, expresion)
  WHERE tipo='RECURSO_DINAMICO_M06' AND estado <> 'ARCHIVADO';
UPDATE gamificacion.recurso_version v SET fecha_publicacion=r.fecha_actualizacion
FROM gamificacion.recurso r WHERE v.id_version=r.id_version_publicada;

-- Las semanas referencian versiones, incluso cuando la pieza ya tiene otra publicada.
CREATE FUNCTION gamificacion.fn_validar_piezas_publicadas() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE pieza record;
BEGIN
  IF NEW.estado <> 'PUBLICADO' THEN RETURN NEW; END IF;
  FOR pieza IN
    SELECT r.estado, v.id_version
    FROM gamificacion.recurso_version v JOIN gamificacion.recurso r USING(id_recurso)
    WHERE v.id_version=NEW.id_version_escenario OR v.id_version=ANY(NEW.accesorios)
    ORDER BY r.id_recurso FOR SHARE OF r
  LOOP
    IF pieza.estado='ARCHIVADO' THEN
      RAISE EXCEPTION 'La pieza está archivada' USING ERRCODE='GM409';
    END IF;
  END LOOP;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_validar_piezas_publicadas
BEFORE INSERT OR UPDATE OF estado, accesorios, id_version_escenario ON gamificacion.contenido_capitulo
FOR EACH ROW EXECUTE FUNCTION gamificacion.fn_validar_piezas_publicadas();

COMMIT;
