import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, ChevronRight, HandCoins, UserPlus } from "lucide-react";
import { requireActiveUser } from "@/dal/context";
import { getOrCreateUserSettings } from "@/dal/settings";
import { listAccountsWithBalances } from "@/dal/accounts";
import { getLoansOverview } from "@/dal/loans";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { CreatePersonForm } from "@/components/loans/create-person-form";
import { CreateLoanForm } from "@/components/loans/create-loan-form";
import { formatMoney, toBanglaDigits } from "@/domain/format";
import { formatDhakaDate, getDhakaDateString } from "@/domain/timezone";
import { BN } from "@/i18n/bn";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: BN.loans.title,
  robots: { index: false, follow: false },
};

export default async function LoansPage() {
  const user = await requireActiveUser();
  const [userSettings, overview, allAccounts] = await Promise.all([
    getOrCreateUserSettings(user),
    getLoansOverview(user),
    listAccountsWithBalances(user),
  ]);

  const activeAccounts = allAccounts.filter((a) => !a.isArchived);
  const digitStyle = userSettings.digitStyle;
  const mainCurrency = overview.mainCurrency;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          {BN.loans.title}
        </h1>
        <p className="text-sm text-muted-foreground">{BN.loans.subtitle}</p>
      </div>

      {/* Top Totals */}
      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>{BN.loans.totalReceivable}</CardDescription>
            <CardTitle className="text-2xl text-emerald-700 dark:text-emerald-400 tabular-nums">
              {formatMoney(overview.totalReceivableBaseMinor, {
                currency: mainCurrency,
                digitStyle,
              })}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>{BN.loans.totalPayable}</CardDescription>
            <CardTitle className="text-2xl text-rose-700 dark:text-rose-400 tabular-nums">
              {formatMoney(overview.totalPayableBaseMinor, {
                currency: mainCurrency,
                digitStyle,
              })}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>{BN.loans.overdueTitle}</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {digitStyle === "bn"
                ? toBanglaDigits(overview.overdueLoans.length)
                : overview.overdueLoans.length}
              টি
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      {/* Overdue Alert List */}
      {overview.overdueLoans.length > 0 ? (
        <Card className="border-destructive/40">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" />
              <CardTitle className="text-base">
                {BN.loans.overdueTitle}
              </CardTitle>
            </div>
          </CardHeader>
          <CardContent className="divide-y divide-border">
            {overview.overdueLoans.map((loan) => (
              <Link
                key={loan.id}
                href={`/loans/${loan.personId}`}
                className="flex items-center justify-between py-2.5 text-sm hover:underline"
              >
                <div>
                  <p className="font-semibold text-foreground">
                    {loan.personName} (
                    {loan.direction === "receivable"
                      ? BN.loans.receivableShort
                      : BN.loans.payableShort}
                    )
                  </p>
                  <p className="text-xs text-destructive">
                    তারিখ:{" "}
                    {loan.dueDate
                      ? formatDhakaDate(loan.dueDate, digitStyle)
                      : "—"}
                  </p>
                </div>
                <span className="font-bold tabular-nums">
                  {formatMoney(loan.remainingMinor, {
                    currency: loan.currency,
                    digitStyle,
                  })}
                </span>
              </Link>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {/* People List */}
      <div className="space-y-3">
        <h2 className="text-lg font-semibold text-foreground">
          {BN.loans.peopleSection}
        </h2>

        {overview.peopleSummaries.length === 0 ? (
          <Card>
            <CardContent className="py-8 text-center text-sm text-muted-foreground">
              {BN.loans.emptyPeople}
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {overview.peopleSummaries.map((person) => (
              <Link
                key={person.id}
                href={`/loans/${person.id}`}
                className="flex min-h-[76px] items-center justify-between rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40 hover:bg-muted/30"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold text-foreground">
                    {person.name}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {person.phone || person.note || "বিস্তারিত দেখুন"}
                  </p>
                  {person.overdueCount > 0 ? (
                    <span className="mt-1 inline-block rounded bg-destructive/15 px-1.5 py-0.5 text-[11px] font-semibold text-destructive">
                      {BN.loans.overdueBadge}
                    </span>
                  ) : null}
                </div>

                <div className="flex items-center gap-2 text-right tabular-nums">
                  <div className="space-y-0.5 text-sm">
                    {person.receivableBaseMinor > 0 ? (
                      <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                        {BN.loans.receivableShort}:{" "}
                        {formatMoney(person.receivableBaseMinor, {
                          currency: mainCurrency,
                          digitStyle,
                        })}
                      </p>
                    ) : null}
                    {person.payableBaseMinor > 0 ? (
                      <p className="font-semibold text-rose-700 dark:text-rose-400">
                        {BN.loans.payableShort}:{" "}
                        {formatMoney(person.payableBaseMinor, {
                          currency: mainCurrency,
                          digitStyle,
                        })}
                      </p>
                    ) : null}
                    {person.receivableBaseMinor === 0 &&
                    person.payableBaseMinor === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        {BN.loans.settledBadge}
                      </p>
                    ) : null}
                  </div>
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      {/* Add Loan Form (when at least 1 person exists) */}
      {overview.peopleSummaries.length > 0 ? (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <HandCoins className="h-5 w-5 text-primary" />
              <CardTitle className="text-lg">{BN.loans.addLoanTitle}</CardTitle>
            </div>
          </CardHeader>
          <CardContent>
            <CreateLoanForm
              people={overview.peopleSummaries.map((p) => ({
                id: p.id,
                name: p.name,
              }))}
              accounts={activeAccounts.map((a) => ({
                id: a.id,
                name: a.name,
                currency: a.currency,
              }))}
              defaultDate={getDhakaDateString()}
            />
          </CardContent>
        </Card>
      ) : null}

      {/* Add Person Form */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <UserPlus className="h-5 w-5 text-primary" />
            <CardTitle className="text-lg">{BN.loans.addPersonTitle}</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          <CreatePersonForm />
        </CardContent>
      </Card>
    </div>
  );
}
