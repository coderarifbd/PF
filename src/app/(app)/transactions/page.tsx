import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Trash2 } from "lucide-react";
import { requireActiveUser } from "@/dal/context";
import { getOrCreateUserSettings } from "@/dal/settings";
import { listAccountsWithBalances } from "@/dal/accounts";
import { listCategoriesWithUsage } from "@/dal/categories";
import { listTransactionsFiltered } from "@/dal/transactions";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TransactionListClient } from "@/components/transactions/transaction-list-client";
import {
  formatMoney,
  parseMoneyInputToMinor,
  toBanglaDigits,
} from "@/domain/format";
import { BN } from "@/i18n/bn";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: BN.transactions.title,
  robots: { index: false, follow: false },
};

interface SearchParams {
  search?: string;
  type?: string;
  accountId?: string;
  categoryId?: string;
  fromDate?: string;
  toDate?: string;
  minAmount?: string;
  maxAmount?: string;
  page?: string;
}

export default async function TransactionsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const user = await requireActiveUser();
  const sp = await searchParams;

  const page = Math.max(1, Number(sp.page ?? "1") || 1);
  const allowedTypes = new Set([
    "all",
    "income",
    "expense",
    "transfer",
    "adjustment",
  ]);
  const typeFilter = (
    sp.type && allowedTypes.has(sp.type) ? sp.type : "all"
  ) as "all" | "income" | "expense" | "transfer" | "adjustment";

  const minMinor = sp.minAmount
    ? (parseMoneyInputToMinor(sp.minAmount) ?? undefined)
    : undefined;
  const maxMinor = sp.maxAmount
    ? (parseMoneyInputToMinor(sp.maxAmount) ?? undefined)
    : undefined;

  const [userSettings, allAccounts, allCategories, result] = await Promise.all([
    getOrCreateUserSettings(user),
    listAccountsWithBalances(user),
    listCategoriesWithUsage(user),
    listTransactionsFiltered(
      {
        search: sp.search || undefined,
        type: typeFilter,
        accountId: sp.accountId || undefined,
        categoryId: sp.categoryId || undefined,
        fromDate: sp.fromDate || undefined,
        toDate: sp.toDate || undefined,
        minAmountMinor: minMinor,
        maxAmountMinor: maxMinor,
        page,
      },
      user,
    ),
  ]);

  const digitStyle = userSettings.digitStyle;
  const mainCurrency = userSettings.mainCurrency;
  const totalPages = Math.max(1, Math.ceil(result.totalCount / result.pageSize));

  function buildPageHref(nextPage: number): string {
    const qs = new URLSearchParams();
    if (sp.search) qs.set("search", sp.search);
    if (typeFilter !== "all") qs.set("type", typeFilter);
    if (sp.accountId) qs.set("accountId", sp.accountId);
    if (sp.categoryId) qs.set("categoryId", sp.categoryId);
    if (sp.fromDate) qs.set("fromDate", sp.fromDate);
    if (sp.toDate) qs.set("toDate", sp.toDate);
    if (sp.minAmount) qs.set("minAmount", sp.minAmount);
    if (sp.maxAmount) qs.set("maxAmount", sp.maxAmount);
    qs.set("page", String(nextPage));
    return `/transactions?${qs.toString()}`;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {BN.transactions.title}
          </h1>
          <p className="text-sm text-muted-foreground">
            {BN.transactions.subtitle}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button asChild variant="outline">
            <Link href="/transactions/trash">
              <Trash2 className="h-4 w-4" />
              <span>ট্র্যাশ</span>
            </Link>
          </Button>
          <Button asChild>
            <Link href="/transactions/new">
              <Plus className="h-4 w-4" />
              <span>{BN.nav.quickAdd}</span>
            </Link>
          </Button>
        </div>
      </div>

      {/* Filtered Totals (computed in SQL) */}
      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>{BN.transactions.filteredIncome}</CardDescription>
            <CardTitle className="text-xl text-emerald-700 dark:text-emerald-400">
              +
              {formatMoney(result.totals.incomeBaseMinor, {
                currency: mainCurrency,
                digitStyle,
              })}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>{BN.transactions.filteredExpense}</CardDescription>
            <CardTitle className="text-xl text-rose-700 dark:text-rose-400">
              -
              {formatMoney(result.totals.expenseBaseMinor, {
                currency: mainCurrency,
                digitStyle,
              })}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>{BN.transactions.filteredNet}</CardDescription>
            <CardTitle className="text-xl">
              {formatMoney(result.totals.netBaseMinor, {
                currency: mainCurrency,
                digitStyle,
                showPlusSign: true,
              })}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      {result.totals.adjustmentsBaseMinor !== 0 ? (
        <div className="rounded-lg border border-border bg-muted/40 px-4 py-2 text-sm text-muted-foreground">
          {BN.transactions.filteredAdjustments}:{" "}
          <strong className="font-semibold text-foreground">
            {formatMoney(result.totals.adjustmentsBaseMinor, {
              currency: mainCurrency,
              digitStyle,
              showPlusSign: true,
            })}
          </strong>
        </div>
      ) : null}

      {/* Search & Filters */}
      <Card>
        <CardContent className="pt-5">
          <form method="GET" action="/transactions" className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-4">
              <Input
                name="search"
                defaultValue={sp.search ?? ""}
                placeholder={BN.transactions.searchPlaceholder}
                className="sm:col-span-2"
              />

              <select
                name="type"
                defaultValue={typeFilter}
                className="flex min-h-[44px] w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground"
              >
                <option value="all">{BN.transactions.filterAllTypes}</option>
                <option value="expense">{BN.transactions.typeExpense}</option>
                <option value="income">{BN.transactions.typeIncome}</option>
                <option value="transfer">{BN.transactions.typeTransfer}</option>
                <option value="adjustment">
                  {BN.transactions.typeAdjustment}
                </option>
              </select>

              <select
                name="accountId"
                defaultValue={sp.accountId ?? ""}
                className="flex min-h-[44px] w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground"
              >
                <option value="">{BN.transactions.filterAllAccounts}</option>
                {allAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid gap-3 sm:grid-cols-5">
              <select
                name="categoryId"
                defaultValue={sp.categoryId ?? ""}
                className="flex min-h-[44px] w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground"
              >
                <option value="">{BN.transactions.filterAllCategories}</option>
                {allCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>

              <Input
                type="date"
                name="fromDate"
                defaultValue={sp.fromDate ?? ""}
                aria-label={BN.transactions.filterFromDate}
              />
              <Input
                type="date"
                name="toDate"
                defaultValue={sp.toDate ?? ""}
                aria-label={BN.transactions.filterToDate}
              />
              <Input
                type="text"
                inputMode="decimal"
                name="minAmount"
                defaultValue={sp.minAmount ?? ""}
                placeholder={BN.transactions.filterMinAmount}
              />
              <Input
                type="text"
                inputMode="decimal"
                name="maxAmount"
                defaultValue={sp.maxAmount ?? ""}
                placeholder={BN.transactions.filterMaxAmount}
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button asChild variant="ghost" size="sm">
                <Link href="/transactions">{BN.transactions.filterReset}</Link>
              </Button>
              <Button type="submit" size="sm">
                {BN.transactions.filterApply}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Results List */}
      {result.items.length === 0 ? (
        <Card>
          <CardContent className="space-y-3 py-10 text-center">
            <p className="font-medium text-foreground">
              {BN.transactions.emptyTitle}
            </p>
            <p className="text-sm text-muted-foreground">
              {BN.transactions.emptyBody}
            </p>
            <Button asChild>
              <Link href="/transactions/new">{BN.transactions.quickAddTitle}</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <TransactionListClient items={result.items} digitStyle={digitStyle} />
      )}

      {/* Pagination */}
      {totalPages > 1 ? (
        <div className="flex items-center justify-between">
          <Button
            asChild={page > 1}
            variant="outline"
            disabled={page <= 1}
          >
            {page > 1 ? (
              <Link href={buildPageHref(page - 1)}>
                {BN.transactions.prevPage}
              </Link>
            ) : (
              <span>{BN.transactions.prevPage}</span>
            )}
          </Button>
          <span className="text-sm text-muted-foreground">
            {digitStyle === "bn" ? toBanglaDigits(page) : page} /{" "}
            {digitStyle === "bn" ? toBanglaDigits(totalPages) : totalPages}
          </span>
          <Button
            asChild={page < totalPages}
            variant="outline"
            disabled={page >= totalPages}
          >
            {page < totalPages ? (
              <Link href={buildPageHref(page + 1)}>
                {BN.transactions.nextPage}
              </Link>
            ) : (
              <span>{BN.transactions.nextPage}</span>
            )}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
