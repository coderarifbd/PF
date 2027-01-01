import type { Metadata } from "next";
import Link from "next/link";
import { Download, Printer } from "lucide-react";
import { z } from "zod";
import { requireActiveUser } from "@/dal/context";
import { listAccountsWithBalances } from "@/dal/accounts";
import { getLoansOverview, getPersonLedger } from "@/dal/loans";
import {
  getAccountStatement,
  getPeriodReport,
  type ReportPeriodMode,
} from "@/dal/reports";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatMoney, toBanglaDigits } from "@/domain/format";
import { formatDhakaDate } from "@/domain/timezone";
import { BN } from "@/i18n/bn";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: BN.reports.title,
  robots: { index: false, follow: false },
};

interface ReportSearchParams {
  mode?: string;
  date?: string;
  month?: string;
  year?: string;
  fromDate?: string;
  toDate?: string;
  accountId?: string;
  personId?: string;
}

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<ReportSearchParams>;
}) {
  const user = await requireActiveUser();
  const sp = await searchParams;

  const allowedModes = new Set<ReportPeriodMode>([
    "daily",
    "monthly",
    "yearly",
    "custom",
  ]);
  const mode: ReportPeriodMode =
    sp.mode && allowedModes.has(sp.mode as ReportPeriodMode)
      ? (sp.mode as ReportPeriodMode)
      : "monthly";

  const [report, allAccounts, loansOverview] = await Promise.all([
    getPeriodReport(
      {
        mode,
        date: sp.date,
        month: sp.month,
        year: sp.year,
        fromDate: sp.fromDate,
        toDate: sp.toDate,
      },
      user,
    ),
    listAccountsWithBalances(user),
    getLoansOverview(user),
  ]);

  const validAccountId =
    sp.accountId && z.string().uuid().safeParse(sp.accountId).success
      ? sp.accountId
      : allAccounts[0]?.id;

  const validPersonId =
    sp.personId && z.string().uuid().safeParse(sp.personId).success
      ? sp.personId
      : undefined;

  const [accountStatement, personLedger] = await Promise.all([
    validAccountId
      ? getAccountStatement(
          {
            accountId: validAccountId,
            fromDate: report.fromDate,
            toDate: report.toDate,
          },
          user,
        )
      : Promise.resolve(null),
    validPersonId ? getPersonLedger(validPersonId, user) : Promise.resolve(null),
  ]);

  const { mainCurrency, digitStyle } = report;
  const fmt = (minor: number, opts?: { showPlusSign?: boolean }) =>
    formatMoney(minor, {
      currency: mainCurrency,
      digitStyle,
      showPlusSign: opts?.showPlusSign,
    });

  const csvQuery = new URLSearchParams({
    fromDate: report.fromDate,
    toDate: report.toDate,
  });
  const printQuery = new URLSearchParams({
    mode,
    fromDate: report.fromDate,
    toDate: report.toDate,
  });
  if (validAccountId) printQuery.set("accountId", validAccountId);

  const txDrilldown = (extra: Record<string, string>) => {
    const qs = new URLSearchParams({
      fromDate: report.fromDate,
      toDate: report.toDate,
      ...extra,
    });
    return `/transactions?${qs.toString()}`;
  };

  function calcDeltaLabel(current: number, previous: number): string {
    const diff = current - previous;
    return fmt(diff, { showPlusSign: true });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {BN.reports.title}
          </h1>
          <p className="text-sm text-muted-foreground">{BN.reports.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="sm">
            <a href={`/api/export/csv?${csvQuery.toString()}`}>
              <Download className="h-4 w-4" />
              <span>{BN.reports.exportCsv}</span>
            </a>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={`/reports/print?${printQuery.toString()}`}>
              <Printer className="h-4 w-4" />
              <span>{BN.reports.printReport}</span>
            </Link>
          </Button>
        </div>
      </div>

      {/* Period Filter Bar */}
      <Card>
        <CardContent className="pt-5">
          <form method="GET" action="/reports" className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { k: "daily", label: BN.reports.periodDaily },
                  { k: "monthly", label: BN.reports.periodMonthly },
                  { k: "yearly", label: BN.reports.periodYearly },
                  { k: "custom", label: BN.reports.periodCustom },
                ] as const
              ).map((tab) => (
                <Link
                  key={tab.k}
                  href={`/reports?mode=${tab.k}`}
                  className={cn(
                    "inline-flex min-h-[40px] items-center rounded-lg border px-3.5 text-sm font-medium transition-colors",
                    mode === tab.k
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-foreground hover:bg-muted",
                  )}
                >
                  {tab.label}
                </Link>
              ))}
            </div>

            <input type="hidden" name="mode" value={mode} />

            <div className="grid gap-3 sm:grid-cols-4 sm:items-end">
              {mode === "daily" ? (
                <Input
                  type="date"
                  name="date"
                  defaultValue={report.fromDate}
                />
              ) : null}
              {mode === "monthly" ? (
                <Input
                  type="month"
                  name="month"
                  defaultValue={report.fromDate.slice(0, 7)}
                />
              ) : null}
              {mode === "yearly" ? (
                <Input
                  type="number"
                  name="year"
                  min={2000}
                  max={2100}
                  defaultValue={report.fromDate.slice(0, 4)}
                />
              ) : null}
              {mode === "custom" ? (
                <>
                  <Input
                    type="date"
                    name="fromDate"
                    defaultValue={report.fromDate}
                  />
                  <Input
                    type="date"
                    name="toDate"
                    defaultValue={report.toDate}
                  />
                </>
              ) : null}

              <select
                name="accountId"
                defaultValue={validAccountId ?? ""}
                className="flex min-h-[44px] w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground"
              >
                <option value="">{BN.reports.selectAccount}</option>
                {allAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.currency})
                  </option>
                ))}
              </select>

              <select
                name="personId"
                defaultValue={validPersonId ?? ""}
                className="flex min-h-[44px] w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground"
              >
                <option value="">{BN.reports.selectPerson}</option>
                {loansOverview.peopleSummaries.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>

              <Button type="submit">{BN.transactions.filterApply}</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        সময়কাল:{" "}
        <strong className="text-foreground">
          {formatDhakaDate(report.fromDate, digitStyle)} –{" "}
          {formatDhakaDate(report.toDate, digitStyle)}
        </strong>{" "}
        · {BN.reports.drilldownHint}
      </p>

      {/* Current vs Previous Period Comparison (clickable drill-down) */}
      <div className="grid gap-3 sm:grid-cols-3">
        <Link href={txDrilldown({ type: "income" })} className="block">
          <Card className="transition-colors hover:border-primary/40">
            <CardHeader className="pb-2">
              <CardDescription>{BN.transactions.filteredIncome}</CardDescription>
              <CardTitle className="text-2xl text-emerald-700 dark:text-emerald-400 tabular-nums">
                +{fmt(report.current.incomeBaseMinor)}
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-0 text-xs text-muted-foreground tabular-nums">
              {BN.reports.previousLabel}: {fmt(report.previous.incomeBaseMinor)}{" "}
              ({calcDeltaLabel(report.current.incomeBaseMinor, report.previous.incomeBaseMinor)})
            </CardContent>
          </Card>
        </Link>

        <Link href={txDrilldown({ type: "expense" })} className="block">
          <Card className="transition-colors hover:border-primary/40">
            <CardHeader className="pb-2">
              <CardDescription>{BN.transactions.filteredExpense}</CardDescription>
              <CardTitle className="text-2xl text-rose-700 dark:text-rose-400 tabular-nums">
                -{fmt(report.current.expenseBaseMinor)}
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-0 text-xs text-muted-foreground tabular-nums">
              {BN.reports.previousLabel}: {fmt(report.previous.expenseBaseMinor)}{" "}
              ({calcDeltaLabel(report.current.expenseBaseMinor, report.previous.expenseBaseMinor)})
            </CardContent>
          </Card>
        </Link>

        <Link href={txDrilldown({})} className="block">
          <Card className="transition-colors hover:border-primary/40">
            <CardHeader className="pb-2">
              <CardDescription>{BN.transactions.filteredNet}</CardDescription>
              <CardTitle className="text-2xl tabular-nums">
                {fmt(report.current.netBaseMinor, { showPlusSign: true })}
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-0 text-xs text-muted-foreground tabular-nums">
              {BN.reports.previousLabel}:{" "}
              {fmt(report.previous.netBaseMinor, { showPlusSign: true })}
            </CardContent>
          </Card>
        </Link>
      </div>

      {/* Income by Source & Expense by Category */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">
              {BN.reports.incomeBySource}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {report.incomeByCategory.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {BN.reports.noData}
              </p>
            ) : (
              <div className="divide-y divide-border">
                {report.incomeByCategory.map((row) => (
                  <Link
                    key={row.categoryId ?? row.name}
                    href={txDrilldown({
                      type: "income",
                      ...(row.categoryId ? { categoryId: row.categoryId } : {}),
                    })}
                    className="flex items-center justify-between py-2.5 text-sm hover:underline"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="h-3 w-3 rounded-full"
                        style={{ backgroundColor: row.color }}
                      />
                      <span className="font-medium text-foreground">
                        {row.name}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        (
                        {digitStyle === "bn"
                          ? toBanglaDigits(row.count)
                          : row.count}
                        )
                      </span>
                    </div>
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                      +{fmt(row.amountBaseMinor)}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">
              {BN.reports.expenseByCategory}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {report.expenseByCategory.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {BN.reports.noData}
              </p>
            ) : (
              <div className="divide-y divide-border">
                {report.expenseByCategory.map((row) => (
                  <Link
                    key={row.categoryId ?? row.name}
                    href={txDrilldown({
                      type: "expense",
                      ...(row.categoryId ? { categoryId: row.categoryId } : {}),
                    })}
                    className="flex items-center justify-between py-2.5 text-sm hover:underline"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="h-3 w-3 rounded-full"
                        style={{ backgroundColor: row.color }}
                      />
                      <span className="font-medium text-foreground">
                        {row.name}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        (
                        {digitStyle === "bn"
                          ? toBanglaDigits(row.count)
                          : row.count}
                        )
                      </span>
                    </div>
                    <span className="font-semibold text-rose-700 dark:text-rose-400 tabular-nums">
                      -{fmt(row.amountBaseMinor)}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Account Statement with Running Balance */}
      {accountStatement ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">
              {BN.reports.accountStatementTitle}: {accountStatement.accountName}
            </CardTitle>
            <CardDescription>
              {formatDhakaDate(accountStatement.fromDate, digitStyle)} –{" "}
              {formatDhakaDate(accountStatement.toDate, digitStyle)}
            </CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead className="border-b border-border text-xs text-muted-foreground">
                <tr>
                  <th className="py-2 pr-3">তারিখ</th>
                  <th className="py-2 pr-3">বিবরণ</th>
                  <th className="py-2 pr-3 text-right">পরিমাণ</th>
                  <th className="py-2 text-right">
                    {BN.reports.runningBalanceCol}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border tabular-nums">
                <tr className="bg-muted/30 font-medium">
                  <td className="py-2 pr-3">
                    {formatDhakaDate(accountStatement.fromDate, digitStyle)}
                  </td>
                  <td className="py-2 pr-3">{BN.reports.openingBalanceRow}</td>
                  <td className="py-2 pr-3 text-right">—</td>
                  <td className="py-2 text-right">
                    {formatMoney(
                      accountStatement.openingBalanceBeforePeriodMinor,
                      {
                        currency: accountStatement.currency,
                        digitStyle,
                      },
                    )}
                  </td>
                </tr>
                {accountStatement.rows.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2 pr-3">
                      {formatDhakaDate(r.dhakaDate, digitStyle)}
                    </td>
                    <td className="py-2 pr-3">
                      {r.categoryName ?? r.note ?? r.type}
                    </td>
                    <td className="py-2 pr-3 text-right font-medium">
                      {formatMoney(r.signedAmountMinor, {
                        currency: accountStatement.currency,
                        digitStyle,
                        showPlusSign: true,
                      })}
                    </td>
                    <td className="py-2 text-right font-semibold">
                      {formatMoney(r.runningBalanceMinor, {
                        currency: accountStatement.currency,
                        digitStyle,
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      ) : null}

      {/* Person-wise Statement */}
      {personLedger ? (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle className="text-lg">
                {BN.reports.personStatementTitle}: {personLedger.person.name}
              </CardTitle>
              <CardDescription>
                {BN.loans.receivableShort}:{" "}
                {fmt(personLedger.receivableBaseMinor)} · {BN.loans.payableShort}
                : {fmt(personLedger.payableBaseMinor)}
              </CardDescription>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link href={`/loans/${personLedger.person.id}`}>বিস্তারিত</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {personLedger.history.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {BN.loans.emptyHistory}
              </p>
            ) : (
              <div className="divide-y divide-border text-sm">
                {personLedger.history.map((h) => (
                  <div
                    key={h.id}
                    className="flex items-center justify-between py-2"
                  >
                    <div>
                      <p className="font-medium">{h.note || h.type}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatDhakaDate(h.dhakaDate, digitStyle)} ·{" "}
                        {h.accountName}
                      </p>
                    </div>
                    <span className="font-semibold tabular-nums">
                      {formatMoney(h.signedAmountMinor, {
                        currency: h.currency,
                        digitStyle,
                        showPlusSign: true,
                      })}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
