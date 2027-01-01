import Link from "next/link";
import { BellRing, ChevronRight, TrendingUp, TriangleAlert } from "lucide-react";
import type { InsightsData } from "@/dal/insights";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  formatMoney,
  toBanglaDigits,
  type CurrencyCode,
  type DigitStyle,
} from "@/domain/format";
import type { Reminder } from "@/domain/insights";
import { formatDhakaDate } from "@/domain/timezone";
import { BN } from "@/i18n/bn";
import { cn } from "@/lib/utils";

const MAX_REMINDERS = 5;

export function RemindersCard({
  reminders,
  digitStyle,
  masked,
}: {
  reminders: Reminder[];
  digitStyle: DigitStyle;
  masked: boolean;
}) {
  if (reminders.length === 0) return null;
  const num = (n: number) =>
    digitStyle === "bn" ? toBanglaDigits(n) : String(n);

  return (
    <Card className="border-amber-500/40">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <BellRing className="h-4 w-4 text-amber-600" aria-hidden="true" />
          <span>{BN.insights.remindersTitle}</span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="divide-y divide-border">
          {reminders.slice(0, MAX_REMINDERS).map((r) => {
            const late = r.kind === "budget" ? r.percentUsed >= 100 : r.daysUntil < 0;
            return (
              <li key={`${r.kind}-${r.id}`}>
                <Link
                  href={r.href}
                  className="flex min-h-[52px] items-center justify-between gap-3 py-2 text-sm"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-foreground">
                      {BN.insights.reminderTitle(r.kind, r.title)}
                    </p>
                    <p
                      className={cn(
                        "text-xs",
                        late ? "text-destructive" : "text-muted-foreground",
                      )}
                    >
                      {r.kind === "budget"
                        ? BN.insights.budgetUsed(num(r.percentUsed))
                        : BN.insights.due(
                            r.daysUntil,
                            num(Math.abs(r.daysUntil)),
                          )}
                    </p>
                  </div>
                  <span className="flex shrink-0 items-center gap-1 font-semibold tabular-nums">
                    {r.kind === "budget"
                      ? null
                      : formatMoney(r.amountMinor, {
                          currency: r.currency,
                          digitStyle,
                          masked,
                        })}
                    <ChevronRight
                      className="h-4 w-4 text-muted-foreground"
                      aria-hidden="true"
                    />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
        {reminders.length > MAX_REMINDERS ? (
          <p className="pt-2 text-xs text-muted-foreground">
            {BN.insights.moreReminders(num(reminders.length - MAX_REMINDERS))}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function SpendingInsights({
  insights,
  totalBalanceMinor,
  currency,
  digitStyle,
  masked,
}: {
  insights: InsightsData;
  totalBalanceMinor: number;
  currency: CurrencyCode;
  digitStyle: DigitStyle;
  masked: boolean;
}) {
  const { week, forecast, unusual } = insights;
  if (!week && !forecast && unusual.length === 0) return null;
  const fmt = (minor: number) =>
    formatMoney(minor, { currency, digitStyle, masked });
  const num = (n: number) =>
    digitStyle === "bn" ? toBanglaDigits(n) : String(n);

  return (
    <div className="space-y-3">
      {unusual.length > 0 ? (
        <ul
          aria-label={BN.insights.unusualTitle}
          className="space-y-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm"
        >
          {unusual.map((u) => (
            <li key={u.categoryId} className="flex items-start gap-2">
              <TriangleAlert
                className="mt-0.5 h-4 w-4 shrink-0 text-amber-600"
                aria-hidden="true"
              />
              <span>
                {BN.insights.unusual(
                  u.categoryName,
                  fmt(u.spentMinor),
                  fmt(u.usualWeeklyMinor),
                )}
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        {week ? (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">
                {BN.insights.weekTitle}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-sm">
              <p className="text-2xl font-bold tabular-nums">
                {fmt(week.spentMinor)}
              </p>
              <p className="text-muted-foreground">
                {BN.insights.weekChange(
                  week.changePercent,
                  num(Math.abs(week.changePercent ?? 0)),
                )}
              </p>
              {week.topCategoryName ? (
                <p className="text-muted-foreground">
                  {BN.insights.weekTop(
                    week.topCategoryName,
                    fmt(week.topCategoryMinor),
                  )}
                </p>
              ) : null}
            </CardContent>
          </Card>
        ) : null}

        {forecast ? (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <TrendingUp className="h-4 w-4 text-primary" aria-hidden="true" />
                <span>{BN.insights.forecastTitle}</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-sm">
              <p className="text-2xl font-bold tabular-nums">
                {fmt(totalBalanceMinor + forecast.expectedBalanceChangeMinor)}
              </p>
              <p className="text-muted-foreground">
                {BN.insights.forecastBalance(
                  formatDhakaDate(forecast.periodEnd, digitStyle),
                )}
              </p>
              <p className="text-muted-foreground">
                {BN.insights.forecastExpense(
                  fmt(forecast.expectedExpenseMinor),
                )}
              </p>
              <p className="text-xs text-muted-foreground">
                {BN.insights.forecastBasis(
                  fmt(forecast.dailySpendMinor),
                  fmt(forecast.upcomingBillsMinor),
                )}
              </p>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
