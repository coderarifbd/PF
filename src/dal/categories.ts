import { and, asc, eq, sql } from "drizzle-orm";
import {
  auditLog,
  budgets,
  categories,
  recurringRules,
  transactions,
} from "@/db/schema";
import { DEFAULT_CATEGORIES } from "@/domain/default-categories";
import {
  withUserDb,
  type AuthenticatedUser,
  type UserScopedTx,
} from "./context";

export type CategoryRecord = typeof categories.$inferSelect;

export interface CategoryWithUsage extends CategoryRecord {
  usageCount: number;
  childCount: number;
}

/**
 * Seeds a personal copy of the default categories for a user if they have none yet.
 * Safe to call multiple times (idempotent).
 */
export async function seedDefaultCategoriesInTx(
  tx: UserScopedTx,
  userId: string,
): Promise<number> {
  const existing = await tx
    .select({ count: sql<string>`count(*)` })
    .from(categories)
    .where(eq(categories.userId, userId));

  if (Number(existing[0]?.count ?? 0) > 0) {
    return 0;
  }

  const parentValues = DEFAULT_CATEGORIES.map((seed, idx) => ({
    userId,
    parentId: null as string | null,
    name: seed.name,
    kind: seed.kind,
    icon: seed.icon,
    color: seed.color,
    sortOrder: (idx + 1) * 10,
  }));

  const insertedParents = await tx
    .insert(categories)
    .values(parentValues)
    .returning();

  const parentIdByKey = new Map<string, string>();
  for (const p of insertedParents) {
    parentIdByKey.set(`${p.kind}:${p.name}`, p.id);
  }

  const subValues: Array<{
    userId: string;
    parentId: string;
    name: string;
    kind: "income" | "expense";
    icon: string;
    color: string;
    sortOrder: number;
  }> = [];

  for (const seed of DEFAULT_CATEGORIES) {
    if (!seed.subCategories || seed.subCategories.length === 0) continue;
    const parentId = parentIdByKey.get(`${seed.kind}:${seed.name}`);
    if (!parentId) continue;

    seed.subCategories.forEach((sub, idx) => {
      subValues.push({
        userId,
        parentId,
        name: sub.name,
        kind: seed.kind,
        icon: sub.icon,
        color: sub.color,
        sortOrder: (idx + 1) * 10,
      });
    });
  }

  if (subValues.length > 0) {
    await tx.insert(categories).values(subValues);
  }

  return insertedParents.length + subValues.length;
}

export async function ensureDefaultCategories(
  user?: AuthenticatedUser,
): Promise<number> {
  return withUserDb(
    async (tx, userId) => seedDefaultCategoriesInTx(tx, userId),
    user,
  );
}

export async function listCategoriesWithUsage(
  user?: AuthenticatedUser,
): Promise<CategoryWithUsage[]> {
  return withUserDb(async (tx, userId) => {
    const allCats = await tx
      .select()
      .from(categories)
      .where(eq(categories.userId, userId))
      .orderBy(
        asc(categories.kind),
        asc(categories.isArchived),
        asc(categories.sortOrder),
        asc(categories.name),
      );

    if (allCats.length === 0) return [];

    const txCounts = await tx
      .select({
        categoryId: transactions.categoryId,
        count: sql<string>`count(*)`,
      })
      .from(transactions)
      .where(eq(transactions.userId, userId))
      .groupBy(transactions.categoryId);

    const budgetCounts = await tx
      .select({
        categoryId: budgets.categoryId,
        count: sql<string>`count(*)`,
      })
      .from(budgets)
      .where(eq(budgets.userId, userId))
      .groupBy(budgets.categoryId);

    const recurringCounts = await tx
      .select({
        categoryId: recurringRules.categoryId,
        count: sql<string>`count(*)`,
      })
      .from(recurringRules)
      .where(eq(recurringRules.userId, userId))
      .groupBy(recurringRules.categoryId);

    const usageMap = new Map<string, number>();
    const addCounts = (
      rows: Array<{ categoryId: string | null; count: string }>,
    ) => {
      for (const r of rows) {
        if (!r.categoryId) continue;
        usageMap.set(
          r.categoryId,
          (usageMap.get(r.categoryId) ?? 0) + Number(r.count),
        );
      }
    };
    addCounts(txCounts);
    addCounts(budgetCounts);
    addCounts(recurringCounts);

    const childCountMap = new Map<string, number>();
    for (const cat of allCats) {
      if (cat.parentId) {
        childCountMap.set(
          cat.parentId,
          (childCountMap.get(cat.parentId) ?? 0) + 1,
        );
      }
    }

    return allCats.map((cat) => ({
      ...cat,
      usageCount: usageMap.get(cat.id) ?? 0,
      childCount: childCountMap.get(cat.id) ?? 0,
    }));
  }, user);
}

export async function createCategory(
  input: {
    name: string;
    kind: "income" | "expense";
    parentId?: string | null;
    icon?: string;
    color?: string;
  },
  user?: AuthenticatedUser,
): Promise<CategoryRecord> {
  return withUserDb(async (tx, userId) => {
    let validParentId: string | null = null;
    if (input.parentId) {
      const parentRows = await tx
        .select()
        .from(categories)
        .where(
          and(
            eq(categories.userId, userId),
            eq(categories.id, input.parentId),
            eq(categories.kind, input.kind),
          ),
        )
        .limit(1);

      if (!parentRows[0]) {
        throw new Error("Parent category not found.");
      }
      // Keep hierarchy max 2 levels deep (Category -> Sub-category)
      validParentId = parentRows[0].parentId ?? parentRows[0].id;
    }

    const [created] = await tx
      .insert(categories)
      .values({
        userId,
        parentId: validParentId,
        name: input.name.trim(),
        kind: input.kind,
        icon: input.icon ?? "tag",
        color: input.color ?? "#0f766e",
      })
      .returning();

    if (!created) {
      throw new Error("Failed to create category.");
    }

    await tx.insert(auditLog).values({
      userId,
      entityType: "category",
      entityId: created.id,
      action: "create",
      beforeJson: null,
      afterJson: created,
    });

    return created;
  }, user);
}

export async function updateCategory(
  categoryId: string,
  input: { name: string; color?: string; icon?: string },
  user?: AuthenticatedUser,
): Promise<CategoryRecord | null> {
  return withUserDb(async (tx, userId) => {
    const existingRows = await tx
      .select()
      .from(categories)
      .where(and(eq(categories.userId, userId), eq(categories.id, categoryId)))
      .limit(1);

    const existing = existingRows[0];
    if (!existing) return null;

    const [updated] = await tx
      .update(categories)
      .set({
        name: input.name.trim(),
        color: input.color ?? existing.color,
        icon: input.icon ?? existing.icon,
        updatedAt: new Date(),
      })
      .where(and(eq(categories.userId, userId), eq(categories.id, categoryId)))
      .returning();

    if (!updated) return null;

    await tx.insert(auditLog).values({
      userId,
      entityType: "category",
      entityId: updated.id,
      action: "update",
      beforeJson: existing,
      afterJson: updated,
    });

    return updated;
  }, user);
}

export async function setCategoryArchived(
  categoryId: string,
  isArchived: boolean,
  user?: AuthenticatedUser,
): Promise<CategoryRecord | null> {
  return withUserDb(async (tx, userId) => {
    const existingRows = await tx
      .select()
      .from(categories)
      .where(and(eq(categories.userId, userId), eq(categories.id, categoryId)))
      .limit(1);

    const existing = existingRows[0];
    if (!existing) return null;

    const [updated] = await tx
      .update(categories)
      .set({ isArchived, updatedAt: new Date() })
      .where(and(eq(categories.userId, userId), eq(categories.id, categoryId)))
      .returning();

    if (!updated) return null;

    await tx.insert(auditLog).values({
      userId,
      entityType: "category",
      entityId: updated.id,
      action: "update",
      beforeJson: existing,
      afterJson: updated,
    });

    return updated;
  }, user);
}

export async function deleteCategoryIfUnused(
  categoryId: string,
  user?: AuthenticatedUser,
): Promise<{ ok: true } | { ok: false; reason: "NOT_FOUND" | "IN_USE" }> {
  return withUserDb(async (tx, userId) => {
    const existingRows = await tx
      .select()
      .from(categories)
      .where(and(eq(categories.userId, userId), eq(categories.id, categoryId)))
      .limit(1);

    const existing = existingRows[0];
    if (!existing) {
      return { ok: false, reason: "NOT_FOUND" };
    }

    const txRef = await tx
      .select({ count: sql<string>`count(*)` })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.categoryId, categoryId),
        ),
      );
    const budgetRef = await tx
      .select({ count: sql<string>`count(*)` })
      .from(budgets)
      .where(
        and(eq(budgets.userId, userId), eq(budgets.categoryId, categoryId)),
      );
    const recurringRef = await tx
      .select({ count: sql<string>`count(*)` })
      .from(recurringRules)
      .where(
        and(
          eq(recurringRules.userId, userId),
          eq(recurringRules.categoryId, categoryId),
        ),
      );
    const childRef = await tx
      .select({ count: sql<string>`count(*)` })
      .from(categories)
      .where(
        and(
          eq(categories.userId, userId),
          eq(categories.parentId, categoryId),
        ),
      );

    const totalRefs =
      Number(txRef[0]?.count ?? 0) +
      Number(budgetRef[0]?.count ?? 0) +
      Number(recurringRef[0]?.count ?? 0) +
      Number(childRef[0]?.count ?? 0);

    if (totalRefs > 0) {
      return { ok: false, reason: "IN_USE" };
    }

    await tx
      .delete(categories)
      .where(and(eq(categories.userId, userId), eq(categories.id, categoryId)));

    await tx.insert(auditLog).values({
      userId,
      entityType: "category",
      entityId: existing.id,
      action: "hard_delete",
      beforeJson: existing,
      afterJson: null,
    });

    return { ok: true };
  }, user);
}

/**
 * Merges sourceCategoryId into targetCategoryId atomically:
 * - Reassigns all transactions, recurring rules, and sub-categories to target
 * - Reassigns non-conflicting budgets (deletes duplicate-month budgets)
 * - Archives sourceCategoryId
 */
export async function mergeCategories(
  sourceCategoryId: string,
  targetCategoryId: string,
  user?: AuthenticatedUser,
): Promise<{ ok: true } | { ok: false; reason: "NOT_FOUND" | "INVALID_MERGE" }> {
  if (sourceCategoryId === targetCategoryId) {
    return { ok: false, reason: "INVALID_MERGE" };
  }

  return withUserDb(async (tx, userId) => {
    const sourceRows = await tx
      .select()
      .from(categories)
      .where(
        and(
          eq(categories.userId, userId),
          eq(categories.id, sourceCategoryId),
        ),
      )
      .limit(1);
    const targetRows = await tx
      .select()
      .from(categories)
      .where(
        and(
          eq(categories.userId, userId),
          eq(categories.id, targetCategoryId),
        ),
      )
      .limit(1);

    const source = sourceRows[0];
    const target = targetRows[0];
    if (!source || !target) {
      return { ok: false, reason: "NOT_FOUND" };
    }
    if (source.kind !== target.kind) {
      return { ok: false, reason: "INVALID_MERGE" };
    }

    await tx
      .update(transactions)
      .set({ categoryId: target.id, updatedAt: new Date() })
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.categoryId, source.id),
        ),
      );

    await tx
      .update(recurringRules)
      .set({ categoryId: target.id, updatedAt: new Date() })
      .where(
        and(
          eq(recurringRules.userId, userId),
          eq(recurringRules.categoryId, source.id),
        ),
      );

    // Move any sub-categories of source to target (unless target itself is a sub-category)
    const newParentForChildren = target.parentId ?? target.id;
    await tx
      .update(categories)
      .set({ parentId: newParentForChildren, updatedAt: new Date() })
      .where(
        and(
          eq(categories.userId, userId),
          eq(categories.parentId, source.id),
        ),
      );

    // Handle budgets safely without violating unique (user_id, month, category_id)
    const sourceBudgets = await tx
      .select()
      .from(budgets)
      .where(
        and(eq(budgets.userId, userId), eq(budgets.categoryId, source.id)),
      );

    for (const b of sourceBudgets) {
      const targetExisting = await tx
        .select()
        .from(budgets)
        .where(
          and(
            eq(budgets.userId, userId),
            eq(budgets.month, b.month),
            eq(budgets.categoryId, target.id),
          ),
        )
        .limit(1);

      if (targetExisting[0]) {
        await tx
          .delete(budgets)
          .where(and(eq(budgets.userId, userId), eq(budgets.id, b.id)));
      } else {
        await tx
          .update(budgets)
          .set({ categoryId: target.id, updatedAt: new Date() })
          .where(and(eq(budgets.userId, userId), eq(budgets.id, b.id)));
      }
    }

    const [archivedSource] = await tx
      .update(categories)
      .set({ isArchived: true, updatedAt: new Date() })
      .where(and(eq(categories.userId, userId), eq(categories.id, source.id)))
      .returning();

    await tx.insert(auditLog).values({
      userId,
      entityType: "category",
      entityId: source.id,
      action: "update",
      beforeJson: source,
      afterJson: {
        ...archivedSource,
        mergedIntoCategoryId: target.id,
      },
    });

    return { ok: true };
  }, user);
}
