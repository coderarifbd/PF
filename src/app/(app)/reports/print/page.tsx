import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { z } from "zod";
import { requireActiveUser } from "@/dal/context";
import {
  getAccountStatement,
  getPeriodReport,
  type ReportPeriodMode,
} from "@/dal/reports";
import { Button } from "@/components/ui/button";
import { PrintButton } from "@/components/reports/print-button";
import { formatMoney } from "@/domain/format";
import { formatDhakaDate, getDhakaDateString } from "@/domain/timezone";
import { BN } from "@/i18n/bn";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: BN.reports.printReport,
  robots: { index: false, follow: false },
};

export default async function PrintReportPage({
  searchParams,
}: {
  searchParams: Promise<{
    mode?: string;
    fromDate?: string;
    toDate?: string;
    accountId?: string;
  }>;
}) {
  const user = await requireActiveUser();
  const sp = await searchParams;

  const mode: ReportPeriodMode =
    sp.fromDate && sp.toDate ? "custom" : "monthly";

  const report = await getPeriodReport(
    {
      mode,
      fromDate: sp.fromDate,
      toDate: sp.toDate,
    },
    user,
  );

  const accountStatement =
    sp.accountId && z.string().uuid().safeParse(sp.accountId).success
      ? await getAccountStatement(
          {
            accountId: sp.accountId,
            fromDate: report.fromDate,
            toDate: report.toDate,
          },
          user,
        )
      : null;

  const { mainCurrency, digitStyle } = report;
  const fmt = (minor: number, opts?: { showPlusSign?: boolean }) =>
    formatMoney(minor, {
      currency: mainCurrency,
      digitStyle,
      showPlusSign: opts?.showPlusSign,
    });

  return (
    <div className="mx-auto max-w-4xl space-y-6 bg-card p-6 rounded-xl border border-border print:border-0 print:p-0">
      <div className="no-print flex items-center justify-between gap-3 border-b border-border pb-4">
        <Button asChild variant="ghost" size="sm">
          <Link href="/reports">
            <ArrowLeft className="h-4 w-4" />
            <span>{BN.app.back}</span>
          </Link>
        </Button>
        <PrintButton />
      </div>

      {/* Print Header */}
      <div className="border-b border-border pb-4">
        <h1 className="text-2xl font-bold">{BN.app.name} — আর্থিক রিপোর্ট</h1>
        <p className="text-sm text-muted-foreground">
          ব্যবহারকারী: {user.name} · সময়কাল:{" "}
          {formatDhakaDate(report.fromDate, digitStyle)} –{" "}
          {formatDhakaDate(report.toDate, digitStyle)} · প্রিন্ট তারিখ:{" "}
          {formatDhakaDate(getDhakaDateString(), digitStyle)}
        </p>
      </div>

      {/* Summary Table */}
      <div className="grid grid-cols-3 gap-4 border-b border-border pb-4 tabular-nums">
        <div>
          <p className="text-xs text-muted-foreground">
            {BN.transactions.filteredIncome}
          </p>
          <p className="text-xl font-bold">
            +{fmt(report.current.incomeBaseMinor)}
          </p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">
            {BN.transactions.filteredExpense}
          </p>
          <p className="text-xl font-bold">
            -{fmt(report.current.expenseBaseMinor)}
          </p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">
            {BN.transactions.filteredNet}
          </p>
          <p className="text-xl font-bold">
            {fmt(report.current.netBaseMinor, { showPlusSign: true })}
          </p>
        </div>
      </div>

      {/* Breakdown Tables */}
      <div className="grid gap-6 sm:grid-cols-2">
        <div>
          <h2 className="mb-2 text-base font-semibold">
            {BN.reports.incomeBySource}
          </h2>
          <table className="w-full text-sm tabular-nums">
            <tbody className="divide-y divide-border">
              {report.incomeByCategory.map((r) => (
                <tr key={r.categoryId ?? r.name}>
                  <td className="py-1.5">{r.name}</td>
                  <td className="py-1.5 text-right font-medium">
                    +{fmt(r.amountBaseMinor)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div>
          <h2 className="mb-2 text-base font-semibold">
            {BN.reports.expenseByCategory}
          </h2>
          <table className="w-full text-sm tabular-nums">
            <tbody className="divide-y divide-border">
              {report.expenseByCategory.map((r) => (
                <tr key={r.categoryId ?? r.name}>
                  <td className="py-1.5">{r.name}</td>
                  <td className="py-1.5 text-right font-medium">
                    -{fmt(r.amountBaseMinor)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Account Statement */}
      {accountStatement ? (
        <div className="pt-2">
          <h2 className="mb-2 text-base font-semibold">
            {BN.reports.accountStatementTitle}: {accountStatement.accountName}
          </h2>
          <table className="w-full text-left text-xs tabular-nums">
            <thead className="border-b border-border">
              <tr>
                <th className="py-1.5 pr-2">তারিখ</th>
                <th className="py-1.5 pr-2">বিবরণ</th>
                <th className="py-1.5 pr-2 text-right">পরিমাণ</th>
                <th className="py-1.5 text-right">
                  {BN.reports.runningBalanceCol}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              <tr>
                <td className="py-1.5 pr-2">
                  {formatDhakaDate(accountStatement.fromDate, digitStyle)}
                </td>
                <td className="py-1.5 pr-2">{BN.reports.openingBalanceRow}</td>
                <td className="py-1.5 pr-2 text-right">—</td>
                <td className="py-1.5 text-right font-medium">
                  {formatMoney(
                    accountStatement.openingBalanceBeforePeriodMinor,
                    { currency: accountStatement.currency, digitStyle },
                  )}
                </td>
              </tr>
              {accountStatement.rows.map((r) => (
                <tr key={r.id}>
                  <td className="py-1.5 pr-2">
                    {formatDhakaDate(r.dhakaDate, digitStyle)}
                  </td>
                  <td className="py-1.5 pr-2">
                    {r.categoryName ?? r.note ?? r.type}
                  </td>
                  <td className="py-1.5 pr-2 text-right">
                    {formatMoney(r.signedAmountMinor, {
                      currency: accountStatement.currency,
                      digitStyle,
                      showPlusSign: true,
                    })}
                  </td>
                  <td className="py-1.5 text-right font-semibold">
                    {formatMoney(r.runningBalanceMinor, {
                      currency: accountStatement.currency,
                      digitStyle,
                    })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
