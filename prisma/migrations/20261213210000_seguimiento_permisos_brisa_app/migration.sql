-- El backend se conecta como brisa_app (docs/SDD.md) y las migraciones de
-- seguimiento solo dieron permisos a dev_backend y brisa_rw. Se copian a
-- brisa_app exactamente los de dev_backend en el esquema, ni uno más.
-- Las tablas o funciones nuevas de seguimiento deben incluir a brisa_app.
DO $$
DECLARE v_sql text;
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'brisa_app')
     OR NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'dev_backend') THEN
    RETURN;
  END IF;
  FOR v_sql IN
    SELECT format('GRANT %s ON SCHEMA seguimiento TO brisa_app', a.privilege_type)
    FROM pg_namespace n, aclexplode(n.nspacl) a
    WHERE n.nspname = 'seguimiento' AND a.grantee = 'dev_backend'::regrole
    UNION ALL
    SELECT format('GRANT %s ON %s %s TO brisa_app', a.privilege_type,
                  CASE WHEN c.relkind = 'S' THEN 'SEQUENCE' ELSE 'TABLE' END, c.oid::regclass)
    FROM pg_class c, aclexplode(c.relacl) a
    WHERE c.relnamespace = 'seguimiento'::regnamespace AND a.grantee = 'dev_backend'::regrole
    UNION ALL
    SELECT format('GRANT %s (%I) ON TABLE %s TO brisa_app', a.privilege_type, t.attname, c.oid::regclass)
    FROM pg_class c JOIN pg_attribute t ON t.attrelid = c.oid, aclexplode(t.attacl) a
    WHERE c.relnamespace = 'seguimiento'::regnamespace AND a.grantee = 'dev_backend'::regrole
    UNION ALL
    SELECT format('GRANT %s ON %s %s TO brisa_app', a.privilege_type,
                  CASE WHEN p.prokind = 'p' THEN 'PROCEDURE' ELSE 'FUNCTION' END, p.oid::regprocedure)
    FROM pg_proc p, aclexplode(p.proacl) a
    WHERE p.pronamespace = 'seguimiento'::regnamespace AND a.grantee = 'dev_backend'::regrole
  LOOP
    EXECUTE v_sql;
  END LOOP;
END
$$;
