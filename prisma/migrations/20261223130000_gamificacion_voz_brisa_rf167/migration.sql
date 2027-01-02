BEGIN;

-- La combinación de situación y canal identifica la frase visible.
CREATE UNIQUE INDEX uq_texto_brisa_vigente
  ON gamificacion.texto_brisa(situacion, canal) WHERE estado = 'PUBLICADO';

-- Una alerta por ausencia, sin información del estudiante que la originó.
CREATE TABLE gamificacion.alerta_voz_brisa (
  situacion gamificacion.situacion_voz_enum NOT NULL,
  canal gamificacion.canal_texto_enum NOT NULL,
  detectada_en timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (situacion, canal)
);

REVOKE ALL ON gamificacion.alerta_voz_brisa FROM PUBLIC;
DO $$ DECLARE r text; BEGIN
  FOREACH r IN ARRAY ARRAY['dev_backend','brisa_app','brisa_rw','dba'] LOOP
    IF EXISTS (SELECT FROM pg_roles WHERE rolname=r) THEN
      EXECUTE format('GRANT SELECT, INSERT, DELETE ON gamificacion.alerta_voz_brisa TO %I', r);
    END IF;
  END LOOP;
END $$;
COMMIT;
