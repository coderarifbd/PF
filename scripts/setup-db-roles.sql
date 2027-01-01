-- =============================================================================
-- Amar Hisab (আমার হিসাব) — Non-Owner Database Roles Setup
-- Run ONCE as `neondb_owner` in Neon SQL Editor AFTER running `pnpm db:migrate`.
-- Replace the placeholder passwords before executing!
-- =============================================================================

-- 1. Runtime application role (CANNOT bypass RLS)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_user') THEN
    CREATE ROLE app_user LOGIN PASSWORD 'REPLACE_WITH_STRONG_APP_USER_PASSWORD'
      NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_user;

-- 2. Restricted Admin role (metadata ONLY — ZERO access to financial tables)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'admin_user') THEN
    CREATE ROLE admin_user LOGIN PASSWORD 'REPLACE_WITH_STRONG_ADMIN_USER_PASSWORD'
      NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END
$$;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM admin_user;
GRANT USAGE ON SCHEMA public TO admin_user;

-- Admin may ONLY access non-financial user metadata, session revocation, config, and admin logs
GRANT SELECT, UPDATE (status, updated_at) ON TABLE "users" TO admin_user;
GRANT SELECT, DELETE ON TABLE "sessions" TO admin_user;
GRANT SELECT, INSERT, UPDATE ON TABLE "app_config" TO admin_user;
GRANT SELECT, INSERT ON TABLE "admin_log" TO admin_user;
