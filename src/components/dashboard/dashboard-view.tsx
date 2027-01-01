"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import {
  CalendarDays,
  ChevronRight,
  Eye,
  EyeOff,
  Plus,
  Wallet,
} from "lucide-react";
import type { DashboardData } from "@/dal/dashboard";
import { toggleHideAmountsAction } from "@/actions/settings";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { CategoryExpenseChart } from "@/components/charts/category-expense-chart";
import { SixMonthTrendChart } from "@/components/charts/six-month-trend-chart";
import { formatMoney, toBanglaDigits } from "@/domain/format";
import { RATE_SCALE } from "@/domain/money";
import { formatDhakaDate } from "@/domain/timezone";
import { BN } from "@/i18n/bn";
import { cn } from "@/lib/utils";

function txTypeLabel(type: string): string {
  switch (type) {
    case "income":
      return BN.transactions.typeIncome;
    case "expense":
      return BN.transactions.typeExpense;
    case "transfer_in":
    case "transfer_out":
      return BN.transactions.typeTransfer;
    case "adjustment":
      return BN.transactions.typeAdjustment;
    default:
      return BN.transactions.typeLoan;
  }
}

export function DashboardView({
  userName,
  data,
}: {
  userName: string;
  data: DashboardData;
}) {
  const [hidden, setHidden] = useState(data.hideAmounts);
  const [isPending, startTransition] = useTransition();

  const { mainCurrency, digitStyle } = data;
  const fmt = (minor: number, opts?: { showPlusSign?: boolean }) =>
    formatMoney(minor, {
      currency: mainCurrency,
      digitStyle,
      masked: hidden,
      showPlusSign: opts?.showPlusSign,
    });

  const rateText = (data.defaultUsdRateMicros / RATE_SCALE).toFixed(2);
  const rateFormatted =
    digitStyle === "bn" ? toBanglaDigits(rateText) : rateText;

  function handleToggleEye() {
    const next = !hidden;
    setHidden(next);
    startTransition(async () => {
      await toggleHideAmountsAction(next);
    });
  }

  const overallBudgetPct =
    data.budget.hasOverallBudget && data.budget.overallLimitMinor > 0
      ? Math.round(
          (data.budget.overallSpentMinor / data.budget.overallLimitMinor) * 100,
        )
      : 0;

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {BN.dashboard.welcome(userName)}
          </h1>
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <CalendarDays className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>
              {formatDhakaDate(data.todayDhaka, digitStyle)}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isPending}
            onClick={handleToggleEye}
            aria-label={
              hidden
                ? BN.dashboard.showAmountsLabel
                : BN.dashboard.hideAmountsLabel
            }
          >
            {hidden ? (
              <Eye className="h-4 w-4" />
            ) : (
              <EyeOff className="h-4 w-4" />
            )}
            <span>
              {hidden
                ? BN.dashboard.showAmountsLabel
                : BN.dashboard.hideAmountsLabel}
            </span>
          </Button>
          <Button asChild size="sm">
            <Link href="/transactions/new">
              <Plus className="h-4 w-4" />
              <span>{BN.nav.quickAdd}</span>
            </Link>
          </Button>
        </div>
      </div>

      {/* Net Worth & Total Balance */}
      <Card>
        <CardHeader className="pb-3">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <CardDescription>{BN.dashboard.totalBalance}</CardDescription>
              <CardTitle className="mt-1 text-3xl font-bold tabular-nums">
                {fmt(data.totalBalanceBaseMinor)}
              </CardTitle>
              {data.hasMixedCurrencies ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  {BN.accounts.rateUsed(rateFormatted)}
                </p>
              ) : null}
            </div>
            <div className="sm:border-l sm:border-border sm:pl-6">
              <CardDescription>{BN.dashboard.netWorth}</CardDescription>
              <CardTitle className="mt-1 text-3xl font-bold text-primary tabular-nums">
                {fmt(data.netWorth.netWorthMinor)}
              </CardTitle>
              <p className="mt-1 text-xs text-muted-foreground">
                {BN.dashboard.assetsLabel} + {BN.dashboard.receivablesLabel} −{" "}
                {BN.dashboard.payablesLabel} −{" "}
                {BN.dashboard.creditCardDuesLabel}
              </p>
            </div>
          </div>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-3 border-t border-border pt-4 text-sm sm:grid-cols-4">
          <div>
            <p className="text-xs text-muted-foreground">
              {BN.dashboard.assetsLabel}
            </p>
            <p className="font-semibold tabular-nums">
              {fmt(data.netWorth.totalAssetsMinor)}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">
              {BN.dashboard.receivablesLabel}
            </p>
            <p className="font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
              {fmt(data.netWorth.receivablesMinor)}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">
              {BN.dashboard.payablesLabel}
            </p>
            <p className="font-semibold text-rose-700 dark:text-rose-400 tabular-nums">
              {fmt(data.netWorth.payablesMinor)}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">
              {BN.dashboard.creditCardDuesLabel}
            </p>
            <p className="font-semibold text-rose-700 dark:text-rose-400 tabular-nums">
              {fmt(data.netWorth.creditCardDuesMinor)}
            </p>
          </div>
        </CardContent>
      </Card>

      {/* This Month Income / Expense / Net */}
      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>{BN.dashboard.thisMonthIncome}</CardDescription>
            <CardTitle className="text-2xl text-emerald-700 dark:text-emerald-400 tabular-nums">
              +{fmt(data.thisMonth.incomeBaseMinor)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>{BN.dashboard.thisMonthExpense}</CardDescription>
            <CardTitle className="text-2xl text-rose-700 dark:text-rose-400 tabular-nums">
              -{fmt(data.thisMonth.expenseBaseMinor)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>{BN.dashboard.thisMonthNet}</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {fmt(data.thisMonth.netBaseMinor, { showPlusSign: true })}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      {data.thisMonth.adjustmentsBaseMinor !== 0 ? (
        <div className="rounded-lg border border-border bg-muted/40 px-4 py-2 text-sm text-muted-foreground">
          {BN.dashboard.thisMonthAdjustments}:{" "}
          <strong className="font-semibold text-foreground tabular-nums">
            {fmt(data.thisMonth.adjustmentsBaseMinor, { showPlusSign: true })}
          </strong>
        </div>
      ) : null}

      {/* Balance per Account */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-foreground">
            {BN.dashboard.accountsSection}
          </h2>
          <Link
            href="/accounts"
            className="text-sm font-medium text-primary hover:underline"
          >
            {BN.dashboard.seeAll}
          </Link>
        </div>

        {data.accounts.length === 0 ? (
          <Card>
            <CardContent className="flex items-center justify-between gap-3 py-5">
              <div className="flex items-center gap-3">
                <Wallet className="h-5 w-5 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">
                  {BN.accounts.emptyTitle}
                </p>
              </div>
              <Button asChild size="sm" variant="outline">
                <Link href="/accounts">{BN.accounts.addAccount}</Link>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.accounts.map((acc) => {
              const isCredit = acc.type === "credit_card";
              const displayAmt = isCredit
                ? Math.abs(acc.currentBalanceMinor)
                : acc.currentBalanceMinor;

              return (
                <Link
                  key={acc.id}
                  href={`/accounts/${acc.id}`}
                  className="flex min-h-[68px] items-center justify-between rounded-xl border border-border bg-card p-3.5 transition-colors hover:border-primary/40 hover:bg-muted/30"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="h-3.5 w-3.5 shrink-0 rounded-full"
                      style={{ backgroundColor: acc.color }}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-foreground">
                        {acc.name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {BN.accounts.types[acc.type]}
                      </p>
                    </div>
                  </div>
                  <div className="text-right tabular-nums">
                    <p className="font-bold text-foreground">
                      {formatMoney(displayAmt, {
                        currency: acc.currency,
                        digitStyle,
                        masked: hidden,
                      })}
                    </p>
                    {isCredit ? (
                      <p className="text-[11px] font-medium text-rose-700 dark:text-rose-400">
                        {BN.accounts.creditCardDue}
                      </p>
                    ) : null}
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>

      {/* Charts Row: Category Breakdown + 6-Month Trend */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">
              {BN.dashboard.categoryChartTitle}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <CategoryExpenseChart
              data={data.categoryExpenses}
              currency={mainCurrency}
              digitStyle={digitStyle}
              masked={hidden}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">
              {BN.dashboard.sixMonthTrendTitle}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <SixMonthTrendChart
              data={data.sixMonthTrend}
              currency={mainCurrency}
              digitStyle={digitStyle}
              masked={hidden}
            />
          </CardContent>
        </Card>
      </div>

      {/* Budget Progress, Upcoming Bills, Dues Summary */}
      <div className="grid gap-4 lg:grid-cols-3">
        {/* Budget Progress */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {BN.dashboard.budgetProgressTitle}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {!data.budget.hasOverallBudget &&
            data.budget.categoryBudgets.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {BN.dashboard.budgetEmpty}
              </p>
            ) : (
              <>
                {data.budget.hasOverallBudget ? (
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-sm">
                      <span className="font-medium">মোট বাজেট</span>
                      <span className="tabular-nums">
                        {digitStyle === "bn"
                          ? toBanglaDigits(overallBudgetPct)
                          : overallBudgetPct}
                        %
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className={cn(
                          "h-full rounded-full transition-all",
                          overallBudgetPct >= 100
                            ? "bg-rose-600"
                            : overallBudgetPct >= 80
                              ? "bg-amber-500"
                              : "bg-primary",
                        )}
                        style={{
                          width: `${Math.min(100, overallBudgetPct)}%`,
                        }}
                      />
                    </div>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {fmt(data.budget.overallSpentMinor)} /{" "}
                      {fmt(data.budget.overallLimitMinor)}
                    </p>
                  </div>
                ) : null}

                {data.budget.categoryBudgets.slice(0, 3).map((b) => {
                  const pct =
                    b.limitMinor > 0
                      ? Math.round((b.spentMinor / b.limitMinor) * 100)
                      : 0;
                  return (
                    <div key={b.categoryId} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="truncate font-medium">
                          {b.categoryName}
                        </span>
                        <span className="tabular-nums">
                          {digitStyle === "bn" ? toBanglaDigits(pct) : pct}%
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className={cn(
                            "h-full rounded-full",
                            pct >= 100
                              ? "bg-rose-600"
                              : pct >= 80
                                ? "bg-amber-500"
                                : "bg-primary",
                          )}
                          style={{ width: `${Math.min(100, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </>
            )}
          </CardContent>
        </Card>

        {/* Upcoming Bills */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {BN.dashboard.upcomingBillsTitle}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {data.upcomingBills.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {BN.dashboard.upcomingBillsEmpty}
              </p>
            ) : (
              <ul className="space-y-2.5 text-sm">
                {data.upcomingBills.map((bill) => (
                  <li
                    key={bill.id}
                    className="flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">
                        {bill.title}
                      </p>
                      <p
                        className={cn(
                          "text-xs",
                          bill.isOverdue
                            ? "font-medium text-destructive"
                            : "text-muted-foreground",
                        )}
                      >
                        {formatDhakaDate(bill.nextDueDate, digitStyle)}
                        {bill.isOverdue
                          ? ` (${BN.dashboard.overdueLabel})`
                          : ""}
                      </p>
                    </div>
                    <span className="shrink-0 font-semibold tabular-nums">
                      {formatMoney(bill.amountMinor, {
                        currency: bill.currency,
                        digitStyle,
                        masked: hidden,
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* Dues Summary */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {BN.dashboard.duesSummaryTitle}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {data.dues.receivablesBaseMinor === 0 &&
            data.dues.payablesBaseMinor === 0 ? (
              <p className="text-sm text-muted-foreground">
                {BN.dashboard.duesEmpty}
              </p>
            ) : (
              <div className="space-y-2.5 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">
                    {BN.dashboard.receivablesLabel}
                  </span>
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {fmt(data.dues.receivablesBaseMinor)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">
                    {BN.dashboard.payablesLabel}
                  </span>
                  <span className="font-semibold text-rose-700 dark:text-rose-400 tabular-nums">
                    {fmt(data.dues.payablesBaseMinor)}
                  </span>
                </div>
                {data.dues.overdueCount > 0 ? (
                  <p className="text-xs font-medium text-destructive">
                    {BN.dashboard.overdueLabel}:{" "}
                    {digitStyle === "bn"
                      ? toBanglaDigits(data.dues.overdueCount)
                      : data.dues.overdueCount}
                    টি
                  </p>
                ) : null}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Latest 5 Transactions */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="text-lg">
            {BN.dashboard.latestTransactionsTitle}
          </CardTitle>
          <Link
            href="/transactions"
            className="inline-flex items-center gap-0.5 text-sm font-medium text-primary hover:underline"
          >
            <span>{BN.dashboard.seeAll}</span>
            <ChevronRight className="h-4 w-4" />
          </Link>
        </CardHeader>
        <CardContent>
          {data.latestTransactions.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">
              {BN.dashboard.latestTransactionsEmpty}
            </p>
          ) : (
            <div className="divide-y divide-border">
              {data.latestTransactions.map((tx) => {
                const isIncome = tx.type === "income";
                const isExpense = tx.type === "expense";
                return (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between gap-3 py-3 text-sm"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={cn(
                            "rounded px-1.5 py-0.5 text-[11px] font-semibold",
                            isIncome
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                              : isExpense
                                ? "bg-rose-500/15 text-rose-700 dark:text-rose-400"
                                : "bg-muted text-muted-foreground",
                          )}
                        >
                          {txTypeLabel(tx.type)}
                        </span>
                        <span className="truncate font-medium text-foreground">
                          {tx.categoryName ?? tx.note ?? txTypeLabel(tx.type)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {formatDhakaDate(tx.dhakaDate, digitStyle)} ·{" "}
                        {tx.accountName}
                      </p>
                    </div>
                    <span
                      className={cn(
                        "shrink-0 font-bold tabular-nums",
                        isIncome
                          ? "text-emerald-700 dark:text-emerald-400"
                          : isExpense
                            ? "text-rose-700 dark:text-rose-400"
                            : "text-foreground",
                      )}
                    >
                      {formatMoney(tx.signedAmountMinor, {
                        currency: tx.currency,
                        digitStyle,
                        showPlusSign: true,
                        masked: hidden,
                      })}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
