-- Crea el usuario de la API en Neon, con permisos mínimos.
-- Se ejecuta una sola vez en el SQL Editor de Neon, con el rol dueño de la base (el que hará las
-- migraciones). Tiene que ser por SQL: los roles creados desde el panel reciben permisos de más.
--
-- El rol nace sin poder conectarse. Después, y sin guardarlo en ningún archivo, ejecutá aparte:
--   ALTER ROLE vigilia_api LOGIN PASSWORD 'una clave larga de tu gestor de contraseñas';
-- y borrá esa consulta del historial del SQL Editor.

BEGIN;

CREATE ROLE vigilia_api NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
ALTER ROLE vigilia_api SET statement_timeout = '8s';
ALTER ROLE vigilia_api SET idle_in_transaction_session_timeout = '15s';

REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO vigilia_api;

-- Vale para las tablas que cree más adelante este mismo rol dueño.
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO vigilia_api;

COMMIT;

-- Comprobación: todas las columnas tienen que decir true.
SELECT
  NOT has_schema_privilege('vigilia_api', 'public', 'CREATE') AS no_crea_tablas,
  NOT has_database_privilege('vigilia_api', current_database(), 'CREATE') AS no_crea_esquemas,
  NOT EXISTS (
    SELECT FROM pg_auth_members WHERE member = 'vigilia_api'::regrole
  ) AS no_hereda_roles,
  NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls) AS sin_poderes,
  coalesce(
    rolconfig @> ARRAY['statement_timeout=8s', 'idle_in_transaction_session_timeout=15s'], false
  ) AS con_tiempos_limite
FROM pg_roles
WHERE rolname = 'vigilia_api';
