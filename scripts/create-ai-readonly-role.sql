-- SELECT-only role for AI-generated queries (Tanya Data, Copilot).
--
-- Run once as the role that owns the lakehouse tables (the one in DATABASE_URL):
--   psql "postgresql://<owner>:<password>@host:5432/<db>" -v ai_password="'<long random password>'" -f scripts/create-ai-readonly-role.sql
-- (psql rejects the "?schema=public" suffix that DATABASE_URL carries, so leave it off)
-- then set AI_DATABASE_URL="postgresql://gaung_ai_readonly:<password>@host:5432/<db>?schema=public"

CREATE ROLE gaung_ai_readonly LOGIN PASSWORD :ai_password
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;

ALTER ROLE gaung_ai_readonly SET default_transaction_read_only = on;

CREATE SCHEMA IF NOT EXISTS bronze;
CREATE SCHEMA IF NOT EXISTS silver;
CREATE SCHEMA IF NOT EXISTS gold;

-- Lakehouse layers only. No grant on "public", so users, sessions and sources stay unreadable.
GRANT USAGE ON SCHEMA bronze, silver, gold TO gaung_ai_readonly;
GRANT SELECT ON ALL TABLES IN SCHEMA bronze, silver, gold TO gaung_ai_readonly;

-- Tables are dropped and recreated by pipelines; keep the grant on new ones.
ALTER DEFAULT PRIVILEGES IN SCHEMA bronze, silver, gold
  GRANT SELECT ON TABLES TO gaung_ai_readonly;
