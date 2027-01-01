import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, MessageCircle } from "lucide-react";
import { z } from "zod";
import { requireActiveUser } from "@/dal/context";
import { getOrCreateUserSettings } from "@/dal/settings";
import { listAccountsWithBalances } from "@/dal/accounts";
import { getPersonLedger } from "@/dal/loans";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { CreateLoanForm } from "@/components/loans/create-loan-form";
import {
  LoanActions,
  PersonActions,
} from "@/components/loans/loan-record-actions";
import { RepaymentForm } from "@/components/loans/repayment-form";
import { formatMoney, type CurrencyCode } from "@/domain/format";
import { toWhatsAppNumber } from "@/domain/phone";
import { formatDhakaDate, getDhakaDateString } from "@/domain/timezone";
import { BN } from "@/i18n/bn";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: BN.loans.title,
  robots: { index: false, follow: false },
};

export default async function PersonLedgerPage({
  params,
}: {
  params: Promise<{ personId: string }>;
}) {
  const { personId } = await params;
  if (!z.string().uuid().safeParse(personId).success) {
    notFound();
  }

  const user = await requireActiveUser();
  const [userSettings, ledger, allAccounts] = await Promise.all([
    getOrCreateUserSettings(user),
    getPersonLedger(personId, user),
    listAccountsWithBalances(user),
  ]);

  if (!ledger) {
    notFound();
  }

  const activeAccounts = allAccounts.filter((a) => !a.isArchived);
  const digitStyle = userSettings.digitStyle;
  const mainCurrency = userSettings.mainCurrency;
  const today = getDhakaDateString();

  // Remind in the currency that was lent, not a converted total.
  const owed = (["BDT", "USD"] as CurrencyCode[])
    .map((currency) => ({
      currency,
      minor: ledger.loans
        .filter((l) => l.direction === "receivable" && l.currency === currency)
        .reduce((sum, l) => sum + l.remainingMinor, 0),
    }))
    .filter((o) => o.minor > 0)
    .map((o) => formatMoney(o.minor, { currency: o.currency, digitStyle }));
  const whatsAppNumber = toWhatsAppNumber(ledger.person.phone);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Button asChild variant="ghost" size="icon" aria-label={BN.app.back}>
          <Link href="/loans">
            <ArrowLeft className="h-5 w-5" />
          </Link>
        </Button>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {ledger.person.name}
          </h1>
          <p className="text-sm text-muted-foreground">
            {ledger.person.phone || ledger.person.note || BN.loans.title}
          </p>
        </div>
      </div>

      <PersonActions
        person={{
          id: ledger.person.id,
          name: ledger.person.name,
          phone: ledger.person.phone,
          note: ledger.person.note,
        }}
      />

      {owed.length > 0 ? (
        whatsAppNumber ? (
          <Button asChild variant="outline" className="w-full sm:w-auto">
            <a
              href={`https://wa.me/${whatsAppNumber}?text=${encodeURIComponent(
                BN.loans.reminderMessage(ledger.person.name, owed.join(" + ")),
              )}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              <span>{BN.loans.whatsAppReminder}</span>
            </a>
          </Button>
        ) : (
          <p className="text-xs text-muted-foreground">
            {BN.loans.whatsAppNeedsPhone}
          </p>
        )
      ) : null}

      {/* Person Summary */}
      <div className="grid gap-3 sm:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>{BN.loans.receivableShort}</CardDescription>
            <CardTitle className="text-2xl text-emerald-700 dark:text-emerald-400 tabular-nums">
              {formatMoney(ledger.receivableBaseMinor, {
                currency: mainCurrency,
                digitStyle,
              })}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>{BN.loans.payableShort}</CardDescription>
            <CardTitle className="text-2xl text-rose-700 dark:text-rose-400 tabular-nums">
              {formatMoney(ledger.payableBaseMinor, {
                currency: mainCurrency,
                digitStyle,
              })}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      {/* Loans List with Repayment Forms */}
      <div className="space-y-3">
        {ledger.loans.map((loan) => {
          const isOpen = loan.status === "open";
          return (
            <Card key={loan.id}>
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        "rounded px-2 py-0.5 text-xs font-semibold",
                        loan.direction === "receivable"
                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                          : "bg-rose-500/15 text-rose-700 dark:text-rose-400",
                      )}
                    >
                      {loan.direction === "receivable"
                        ? BN.loans.receivableShort
                        : BN.loans.payableShort}
                    </span>
                    {loan.isOpeningDue ? (
                      <span className="rounded bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                        {BN.loans.openingDueBadge}
                      </span>
                    ) : null}
                    {loan.isOverdue ? (
                      <span className="rounded bg-destructive/15 px-2 py-0.5 text-xs font-semibold text-destructive">
                        {BN.loans.overdueBadge}
                      </span>
                    ) : null}
                    {!isOpen ? (
                      <span className="rounded bg-primary/15 px-2 py-0.5 text-xs font-semibold text-primary">
                        {BN.loans.settledBadge}
                      </span>
                    ) : null}
                  </div>
                  {loan.dueDate ? (
                    <span className="text-xs text-muted-foreground">
                      পরিশোধের তারিখ: {formatDhakaDate(loan.dueDate, digitStyle)}
                    </span>
                  ) : null}
                </div>
                {loan.note ? (
                  <CardDescription className="pt-1">{loan.note}</CardDescription>
                ) : null}
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-3 gap-2 text-sm tabular-nums">
                  <div>
                    <p className="text-xs text-muted-foreground">
                      {BN.loans.principalLabel}
                    </p>
                    <p className="font-semibold">
                      {formatMoney(loan.principalMinor, {
                        currency: loan.currency,
                        digitStyle,
                      })}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">
                      {BN.loans.repaidLabel}
                    </p>
                    <p className="font-semibold">
                      {formatMoney(loan.repaidMinor, {
                        currency: loan.currency,
                        digitStyle,
                      })}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">
                      {BN.loans.remainingLabel}
                    </p>
                    <p className="font-bold text-primary">
                      {formatMoney(loan.remainingMinor, {
                        currency: loan.currency,
                        digitStyle,
                      })}
                    </p>
                  </div>
                </div>

                {isOpen ? (
                  <RepaymentForm
                    loanId={loan.id}
                    personId={ledger.person.id}
                    currency={loan.currency}
                    remainingMinor={loan.remainingMinor}
                    accounts={activeAccounts.map((a) => ({
                      id: a.id,
                      name: a.name,
                      currency: a.currency,
                    }))}
                    defaultDate={today}
                    digitStyle={digitStyle}
                  />
                ) : null}

                <LoanActions
                  loan={{
                    id: loan.id,
                    principalMinor: loan.principalMinor,
                    currency: loan.currency,
                    dueDate: loan.dueDate,
                    note: loan.note,
                  }}
                />
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Add Another Loan for this Person */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{BN.loans.addLoanTitle}</CardTitle>
        </CardHeader>
        <CardContent>
          <CreateLoanForm
            people={[{ id: ledger.person.id, name: ledger.person.name }]}
            accounts={activeAccounts.map((a) => ({
              id: a.id,
              name: a.name,
              currency: a.currency,
            }))}
            defaultDate={today}
            defaultPersonId={ledger.person.id}
          />
        </CardContent>
      </Card>

      {/* Full History */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{BN.loans.historyTitle}</CardTitle>
        </CardHeader>
        <CardContent>
          {ledger.history.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">
              {BN.loans.emptyHistory}
            </p>
          ) : (
            <div className="divide-y divide-border">
              {ledger.history.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 py-2.5 text-sm"
                >
                  <div>
                    <p className="font-medium text-foreground">
                      {item.note || item.type}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatDhakaDate(item.dhakaDate, digitStyle)} ·{" "}
                      {item.accountName}
                    </p>
                  </div>
                  <span className="font-semibold tabular-nums">
                    {formatMoney(item.signedAmountMinor, {
                      currency: item.currency,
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
    </div>
  );
}
