-- Custom SQL migration: Enable & Force PostgreSQL Row Level Security (RLS)
-- Fail-closed policy: if app.current_user_id is unset or empty, nullif returns NULL
-- and (user_id = NULL) evaluates to UNKNOWN/FALSE, denying all rows.

-- 1. Helper list of all user-owned financial tables
ALTER TABLE "settings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "settings" FORCE ROW LEVEL SECURITY;
CREATE POLICY "settings_user_isolation" ON "settings"
  USING ("user_id" = nullif(current_setting('app.current_user_id', true), '')::uuid)
  WITH CHECK ("user_id" = nullif(current_setting('app.current_user_id', true), '')::uuid);

ALTER TABLE "accounts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "accounts" FORCE ROW LEVEL SECURITY;
CREATE POLICY "accounts_user_isolation" ON "accounts"
  USING ("user_id" = nullif(current_setting('app.current_user_id', true), '')::uuid)
  WITH CHECK ("user_id" = nullif(current_setting('app.current_user_id', true), '')::uuid);

ALTER TABLE "categories" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "categories" FORCE ROW LEVEL SECURITY;
CREATE POLICY "categories_user_isolation" ON "categories"
  USING ("user_id" = nullif(current_setting('app.current_user_id', true), '')::uuid)
  WITH CHECK ("user_id" = nullif(current_setting('app.current_user_id', true), '')::uuid);

ALTER TABLE "people" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "people" FORCE ROW LEVEL SECURITY;
CREATE POLICY "people_user_isolation" ON "people"
  USING ("user_id" = nullif(current_setting('app.current_user_id', true), '')::uuid)
  WITH CHECK ("user_id" = nullif(current_setting('app.current_user_id', true), '')::uuid);

ALTER TABLE "loans" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "loans" FORCE ROW LEVEL SECURITY;
CREATE POLICY "loans_user_isolation" ON "loans"
  USING ("user_id" = nullif(current_setting('app.current_user_id', true), '')::uuid)
  WITH CHECK ("user_id" = nullif(current_setting('app.current_user_id', true), '')::uuid);

ALTER TABLE "transactions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "transactions" FORCE ROW LEVEL SECURITY;
CREATE POLICY "transactions_user_isolation" ON "transactions"
  USING ("user_id" = nullif(current_setting('app.current_user_id', true), '')::uuid)
  WITH CHECK ("user_id" = nullif(current_setting('app.current_user_id', true), '')::uuid);

ALTER TABLE "tags" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tags" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tags_user_isolation" ON "tags"
  USING ("user_id" = nullif(current_setting('app.current_user_id', true), '')::uuid)
  WITH CHECK ("user_id" = nullif(current_setting('app.current_user_id', true), '')::uuid);

ALTER TABLE "transaction_tags" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "transaction_tags" FORCE ROW LEVEL SECURITY;
CREATE POLICY "transaction_tags_user_isolation" ON "transaction_tags"
  USING ("user_id" = nullif(current_setting('app.current_user_id', true), '')::uuid)
  WITH CHECK ("user_id" = nullif(current_setting('app.current_user_id', true), '')::uuid);

ALTER TABLE "budgets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "budgets" FORCE ROW LEVEL SECURITY;
CREATE POLICY "budgets_user_isolation" ON "budgets"
  USING ("user_id" = nullif(current_setting('app.current_user_id', true), '')::uuid)
  WITH CHECK ("user_id" = nullif(current_setting('app.current_user_id', true), '')::uuid);

ALTER TABLE "recurring_rules" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "recurring_rules" FORCE ROW LEVEL SECURITY;
CREATE POLICY "recurring_rules_user_isolation" ON "recurring_rules"
  USING ("user_id" = nullif(current_setting('app.current_user_id', true), '')::uuid)
  WITH CHECK ("user_id" = nullif(current_setting('app.current_user_id', true), '')::uuid);

ALTER TABLE "recurring_occurrences" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "recurring_occurrences" FORCE ROW LEVEL SECURITY;
CREATE POLICY "recurring_occurrences_user_isolation" ON "recurring_occurrences"
  USING ("user_id" = nullif(current_setting('app.current_user_id', true), '')::uuid)
  WITH CHECK ("user_id" = nullif(current_setting('app.current_user_id', true), '')::uuid);

ALTER TABLE "savings_goals" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "savings_goals" FORCE ROW LEVEL SECURITY;
CREATE POLICY "savings_goals_user_isolation" ON "savings_goals"
  USING ("user_id" = nullif(current_setting('app.current_user_id', true), '')::uuid)
  WITH CHECK ("user_id" = nullif(current_setting('app.current_user_id', true), '')::uuid);

ALTER TABLE "goal_allocations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "goal_allocations" FORCE ROW LEVEL SECURITY;
CREATE POLICY "goal_allocations_user_isolation" ON "goal_allocations"
  USING ("user_id" = nullif(current_setting('app.current_user_id', true), '')::uuid)
  WITH CHECK ("user_id" = nullif(current_setting('app.current_user_id', true), '')::uuid);

ALTER TABLE "attachments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "attachments" FORCE ROW LEVEL SECURITY;
CREATE POLICY "attachments_user_isolation" ON "attachments"
  USING ("user_id" = nullif(current_setting('app.current_user_id', true), '')::uuid)
  WITH CHECK ("user_id" = nullif(current_setting('app.current_user_id', true), '')::uuid);

ALTER TABLE "audit_log" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "audit_log" FORCE ROW LEVEL SECURITY;
CREATE POLICY "audit_log_user_isolation" ON "audit_log"
  USING ("user_id" = nullif(current_setting('app.current_user_id', true), '')::uuid)
  WITH CHECK ("user_id" = nullif(current_setting('app.current_user_id', true), '')::uuid);

-- 2. Default global config (admin-controlled registration toggle)
INSERT INTO "app_config" ("key", "value")
VALUES ('registration_enabled', 'true'::jsonb)
ON CONFLICT ("key") DO NOTHING;
