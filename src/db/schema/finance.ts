import {
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { users } from "./auth";

export const settings = pgTable(
  "settings",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    mainCurrency: text("main_currency", { enum: ["BDT", "USD"] })
      .notNull()
      .default("BDT"),
    defaultUsdRateMicros: bigint("default_usd_rate_micros", { mode: "number" })
      .notNull()
      .default(120_000_000),
    digitStyle: text("digit_style", { enum: ["bn", "en"] })
      .notNull()
      .default("bn"),
    monthStartDay: integer("month_start_day").notNull().default(1),
    theme: text("theme", { enum: ["light", "dark", "system"] })
      .notNull()
      .default("system"),
    hideAmounts: boolean("hide_amounts").notNull().default(false),
    onboardingCompleted: boolean("onboarding_completed")
      .notNull()
      .default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      "settings_main_currency_check",
      sql`${table.mainCurrency} IN ('BDT', 'USD')`,
    ),
    check(
      "settings_usd_rate_positive_check",
      sql`${table.defaultUsdRateMicros} > 0`,
    ),
    check(
      "settings_digit_style_check",
      sql`${table.digitStyle} IN ('bn', 'en')`,
    ),
    check(
      "settings_month_start_day_check",
      sql`${table.monthStartDay} BETWEEN 1 AND 28`,
    ),
    check(
      "settings_theme_check",
      sql`${table.theme} IN ('light', 'dark', 'system')`,
    ),
  ],
);

export const accounts = pgTable(
  "accounts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    type: text("type", {
      enum: [
        "cash",
        "bank",
        "bkash",
        "nagad",
        "rocket",
        "payoneer",
        "binance",
        "savings",
        "credit_card",
      ],
    }).notNull(),
    currency: text("currency", { enum: ["BDT", "USD"] })
      .notNull()
      .default("BDT"),
    openingBalanceMinor: bigint("opening_balance_minor", { mode: "number" })
      .notNull()
      .default(0),
    openingDate: date("opening_date").notNull(),
    icon: text("icon").notNull().default("wallet"),
    color: text("color").notNull().default("#0f766e"),
    isArchived: boolean("is_archived").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_accounts_user_id_id").on(table.userId, table.id),
    check("accounts_currency_check", sql`${table.currency} IN ('BDT', 'USD')`),
    index("idx_accounts_user_archived_sort").on(
      table.userId,
      table.isArchived,
      table.sortOrder,
    ),
  ],
);

export const categories = pgTable(
  "categories",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    parentId: uuid("parent_id"),
    name: text("name").notNull(),
    kind: text("kind", { enum: ["income", "expense"] }).notNull(),
    icon: text("icon").notNull().default("tag"),
    color: text("color").notNull().default("#0f766e"),
    isArchived: boolean("is_archived").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_categories_user_id_id").on(table.userId, table.id),
    foreignKey({
      columns: [table.userId, table.parentId],
      foreignColumns: [table.userId, table.id],
      name: "fk_categories_user_parent",
    }).onDelete("restrict"),
    check("categories_kind_check", sql`${table.kind} IN ('income', 'expense')`),
    index("idx_categories_user_kind_sort").on(
      table.userId,
      table.kind,
      table.sortOrder,
    ),
  ],
);

export const people = pgTable(
  "people",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    phone: text("phone"),
    note: text("note"),
    isArchived: boolean("is_archived").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_people_user_id_id").on(table.userId, table.id),
    index("idx_people_user_name").on(table.userId, table.name),
  ],
);

export const loans = pgTable(
  "loans",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    personId: uuid("person_id").notNull(),
    direction: text("direction", { enum: ["receivable", "payable"] }).notNull(),
    currency: text("currency", { enum: ["BDT", "USD"] })
      .notNull()
      .default("BDT"),
    principalMinor: bigint("principal_minor", { mode: "number" }).notNull(),
    isOpeningDue: boolean("is_opening_due").notNull().default(false),
    dueDate: date("due_date"),
    note: text("note"),
    status: text("status", { enum: ["open", "settled"] })
      .notNull()
      .default("open"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_loans_user_id_id").on(table.userId, table.id),
    foreignKey({
      columns: [table.userId, table.personId],
      foreignColumns: [people.userId, people.id],
      name: "fk_loans_user_person",
    }).onDelete("restrict"),
    check(
      "loans_direction_check",
      sql`${table.direction} IN ('receivable', 'payable')`,
    ),
    check("loans_currency_check", sql`${table.currency} IN ('BDT', 'USD')`),
    check("loans_principal_positive_check", sql`${table.principalMinor} > 0`),
    check("loans_status_check", sql`${table.status} IN ('open', 'settled')`),
    index("idx_loans_user_person_status").on(
      table.userId,
      table.personId,
      table.status,
    ),
    index("idx_loans_user_due_date").on(table.userId, table.dueDate),
  ],
);

export const transactions = pgTable(
  "transactions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type", {
      enum: [
        "income",
        "expense",
        "transfer_out",
        "transfer_in",
        "loan_given",
        "loan_taken",
        "loan_repayment_in",
        "loan_repayment_out",
        "adjustment",
      ],
    }).notNull(),
    accountId: uuid("account_id").notNull(),
    categoryId: uuid("category_id"),
    personId: uuid("person_id"),
    loanId: uuid("loan_id"),
    transferGroupId: uuid("transfer_group_id"),
    signedAmountMinor: bigint("signed_amount_minor", {
      mode: "number",
    }).notNull(),
    currency: text("currency", { enum: ["BDT", "USD"] })
      .notNull()
      .default("BDT"),
    exchangeRateMicros: bigint("exchange_rate_micros", { mode: "number" })
      .notNull()
      .default(1_000_000),
    baseAmountMinor: bigint("base_amount_minor", { mode: "number" }).notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    dhakaDate: date("dhaka_date").notNull(),
    note: text("note"),
    idempotencyKey: text("idempotency_key"),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_transactions_user_id_id").on(table.userId, table.id),
    foreignKey({
      columns: [table.userId, table.accountId],
      foreignColumns: [accounts.userId, accounts.id],
      name: "fk_transactions_user_account",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.userId, table.categoryId],
      foreignColumns: [categories.userId, categories.id],
      name: "fk_transactions_user_category",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.userId, table.personId],
      foreignColumns: [people.userId, people.id],
      name: "fk_transactions_user_person",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.userId, table.loanId],
      foreignColumns: [loans.userId, loans.id],
      name: "fk_transactions_user_loan",
    }).onDelete("restrict"),
    check(
      "transactions_currency_check",
      sql`${table.currency} IN ('BDT', 'USD')`,
    ),
    check(
      "transactions_exchange_rate_positive_check",
      sql`${table.exchangeRateMicros} > 0`,
    ),
    check(
      "transactions_sign_by_type_check",
      sql`(
        (${table.type} IN ('income', 'transfer_in', 'loan_taken', 'loan_repayment_in') AND ${table.signedAmountMinor} > 0)
        OR (${table.type} IN ('expense', 'transfer_out', 'loan_given', 'loan_repayment_out') AND ${table.signedAmountMinor} < 0)
        OR (${table.type} = 'adjustment' AND ${table.signedAmountMinor} <> 0)
      )`,
    ),
    uniqueIndex("uq_transactions_user_idempotency")
      .on(table.userId, table.idempotencyKey)
      .where(sql`${table.idempotencyKey} IS NOT NULL`),
    index("idx_transactions_user_date").on(table.userId, table.dhakaDate),
    index("idx_transactions_user_account_date").on(
      table.userId,
      table.accountId,
      table.dhakaDate,
    ),
    index("idx_transactions_user_category_date").on(
      table.userId,
      table.categoryId,
      table.dhakaDate,
    ),
    index("idx_transactions_user_loan").on(table.userId, table.loanId),
    index("idx_transactions_user_transfer_group").on(
      table.userId,
      table.transferGroupId,
    ),
  ],
);

export const tags = pgTable(
  "tags",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_tags_user_id_id").on(table.userId, table.id),
    uniqueIndex("uq_tags_user_name").on(table.userId, table.name),
  ],
);

export const transactionTags = pgTable(
  "transaction_tags",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    transactionId: uuid("transaction_id").notNull(),
    tagId: uuid("tag_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({
      columns: [table.userId, table.transactionId, table.tagId],
      name: "pk_transaction_tags",
    }),
    foreignKey({
      columns: [table.userId, table.transactionId],
      foreignColumns: [transactions.userId, transactions.id],
      name: "fk_transaction_tags_user_tx",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.userId, table.tagId],
      foreignColumns: [tags.userId, tags.id],
      name: "fk_transaction_tags_user_tag",
    }).onDelete("cascade"),
  ],
);

export const budgets = pgTable(
  "budgets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    month: text("month").notNull(), // YYYY-MM in Asia/Dhaka
    categoryId: uuid("category_id"), // NULL = overall monthly budget
    limitMinor: bigint("limit_minor", { mode: "number" }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.userId, table.categoryId],
      foreignColumns: [categories.userId, categories.id],
      name: "fk_budgets_user_category",
    }).onDelete("cascade"),
    check("budgets_limit_positive_check", sql`${table.limitMinor} > 0`),
    check("budgets_month_format_check", sql`${table.month} ~ '^[0-9]{4}-[0-9]{2}$'`),
    index("idx_budgets_user_month").on(table.userId, table.month),
    uniqueIndex("uq_budgets_user_month_category").on(
      table.userId,
      table.month,
      sql`COALESCE(${table.categoryId}, '00000000-0000-0000-0000-000000000000'::uuid)`,
    ),
  ],
);

export const recurringRules = pgTable(
  "recurring_rules",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    type: text("type", { enum: ["income", "expense", "transfer"] }).notNull(),
    accountId: uuid("account_id").notNull(),
    toAccountId: uuid("to_account_id"),
    categoryId: uuid("category_id"),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    currency: text("currency", { enum: ["BDT", "USD"] })
      .notNull()
      .default("BDT"),
    frequency: text("frequency", {
      enum: ["daily", "weekly", "monthly", "yearly"],
    }).notNull(),
    dayOfMonth: integer("day_of_month"),
    nextDueDate: date("next_due_date").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_recurring_rules_user_id_id").on(table.userId, table.id),
    foreignKey({
      columns: [table.userId, table.accountId],
      foreignColumns: [accounts.userId, accounts.id],
      name: "fk_recurring_rules_user_account",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.userId, table.toAccountId],
      foreignColumns: [accounts.userId, accounts.id],
      name: "fk_recurring_rules_user_to_account",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.userId, table.categoryId],
      foreignColumns: [categories.userId, categories.id],
      name: "fk_recurring_rules_user_category",
    }).onDelete("restrict"),
    check("recurring_rules_amount_positive_check", sql`${table.amountMinor} > 0`),
    check(
      "recurring_rules_day_of_month_check",
      sql`${table.dayOfMonth} IS NULL OR (${table.dayOfMonth} BETWEEN 1 AND 31)`,
    ),
    index("idx_recurring_rules_user_active_due").on(
      table.userId,
      table.isActive,
      table.nextDueDate,
    ),
  ],
);

export const recurringOccurrences = pgTable(
  "recurring_occurrences",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    ruleId: uuid("rule_id").notNull(),
    dueDate: date("due_date").notNull(),
    status: text("status", { enum: ["confirmed", "skipped"] }).notNull(),
    transactionId: uuid("transaction_id"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.userId, table.ruleId],
      foreignColumns: [recurringRules.userId, recurringRules.id],
      name: "fk_recurring_occ_user_rule",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.userId, table.transactionId],
      foreignColumns: [transactions.userId, transactions.id],
      name: "fk_recurring_occ_user_tx",
    }).onDelete("set null"),
    uniqueIndex("uq_recurring_occ_user_rule_date").on(
      table.userId,
      table.ruleId,
      table.dueDate,
    ),
    index("idx_recurring_occ_user_due").on(table.userId, table.dueDate),
  ],
);

export const savingsGoals = pgTable(
  "savings_goals",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    accountId: uuid("account_id").notNull(),
    targetMinor: bigint("target_minor", { mode: "number" }).notNull(),
    targetDate: date("target_date"),
    isArchived: boolean("is_archived").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_savings_goals_user_id_id").on(table.userId, table.id),
    foreignKey({
      columns: [table.userId, table.accountId],
      foreignColumns: [accounts.userId, accounts.id],
      name: "fk_savings_goals_user_account",
    }).onDelete("restrict"),
    check("savings_goals_target_positive_check", sql`${table.targetMinor} > 0`),
    index("idx_savings_goals_user_account").on(table.userId, table.accountId),
  ],
);

export const goalAllocations = pgTable(
  "goal_allocations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    goalId: uuid("goal_id").notNull(),
    allocatedMinor: bigint("allocated_minor", { mode: "number" }).notNull(),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.userId, table.goalId],
      foreignColumns: [savingsGoals.userId, savingsGoals.id],
      name: "fk_goal_allocations_user_goal",
    }).onDelete("cascade"),
    check(
      "goal_allocations_non_negative_check",
      sql`${table.allocatedMinor} >= 0`,
    ),
    index("idx_goal_allocations_user_goal").on(table.userId, table.goalId),
  ],
);

export const attachments = pgTable(
  "attachments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    transactionId: uuid("transaction_id").notNull(),
    storageKey: text("storage_key").notNull().unique(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.userId, table.transactionId],
      foreignColumns: [transactions.userId, transactions.id],
      name: "fk_attachments_user_tx",
    }).onDelete("cascade"),
    check("attachments_size_positive_check", sql`${table.sizeBytes} > 0`),
    index("idx_attachments_user_tx").on(table.userId, table.transactionId),
  ],
);

/** Devices that asked for reminder notifications (Web Push). */
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_push_subscriptions_user_endpoint").on(
      table.userId,
      table.endpoint,
    ),
  ],
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    action: text("action", {
      enum: ["create", "update", "soft_delete", "restore", "hard_delete"],
    }).notNull(),
    beforeJson: jsonb("before_json"),
    afterJson: jsonb("after_json"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_audit_log_user_created").on(table.userId, table.createdAt),
    index("idx_audit_log_user_entity").on(
      table.userId,
      table.entityType,
      table.entityId,
    ),
  ],
);
