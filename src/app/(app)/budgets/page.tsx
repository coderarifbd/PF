import type { Metadata } from "next";
import { requireActiveUser } from "@/dal/context";
import { getOrCreateUserSettings } from "@/dal/settings";
import { listCategoriesWithUsage } from "@/dal/categories";
import { getMonthlyBudgets } from "@/dal/budgets";
import { BudgetManager } from "@/components/budgets/budget-manager";
import { getDhakaYearMonth } from "@/domain/timezone";
import { BN } from "@/i18n/bn";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: BN.budgets.title,
  robots: { index: false, follow: false },
};

export default async function BudgetsPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const user = await requireActiveUser();
  const sp = await searchParams;
  const month =
    sp.month && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : getDhakaYearMonth();

  const [userSettings, budgetsData, categories] = await Promise.all([
    getOrCreateUserSettings(user),
    getMonthlyBudgets(month, user),
    listCategoriesWithUsage(user),
  ]);

  const expenseCategories = categories
    .filter((c) => c.kind === "expense" && !c.isArchived)
    .map((c) => ({ id: c.id, name: c.name }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          {BN.budgets.title}
        </h1>
        <p className="text-sm text-muted-foreground">{BN.budgets.subtitle}</p>
      </div>

      <BudgetManager
        data={budgetsData}
        expenseCategories={expenseCategories}
        digitStyle={userSettings.digitStyle}
      />
    </div>
  );
}
