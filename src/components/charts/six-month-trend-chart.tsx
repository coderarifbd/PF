"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { DashboardMonthTrendPoint } from "@/dal/dashboard";
import {
  formatMoney,
  toBanglaDigits,
  type CurrencyCode,
  type DigitStyle,
} from "@/domain/format";
import { BN } from "@/i18n/bn";

const BN_MONTHS = [
  "জানু",
  "ফেব্রু",
  "মার্চ",
  "এপ্রি",
  "মে",
  "জুন",
  "জুলা",
  "আগ",
  "সেপ্টে",
  "অক্টো",
  "নভে",
  "ডিসে",
] as const;

function formatMonthLabel(yearMonth: string, digitStyle: DigitStyle): string {
  const [y, m] = yearMonth.split("-");
  const idx = Number(m) - 1;
  const monthName = BN_MONTHS[idx] ?? m;
  const shortYear = (y ?? "").slice(-2);
  const yr = digitStyle === "bn" ? toBanglaDigits(shortYear) : shortYear;
  return `${monthName} '${yr}`;
}

export function SixMonthTrendChart({
  data,
  currency,
  digitStyle,
  masked,
}: {
  data: DashboardMonthTrendPoint[];
  currency: CurrencyCode;
  digitStyle: DigitStyle;
  masked: boolean;
}) {
  const chartData = data.map((point) => ({
    label: formatMonthLabel(point.yearMonth, digitStyle),
    income: point.incomeBaseMinor / 100,
    expense: point.expenseBaseMinor / 100,
    incomeMinor: point.incomeBaseMinor,
    expenseMinor: point.expenseBaseMinor,
  }));

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={chartData}
          margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
        >
          <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
          <XAxis dataKey="label" tick={{ fontSize: 12 }} />
          <YAxis
            tick={{ fontSize: 11 }}
            width={48}
            tickFormatter={(val) => {
              if (masked) return "•••";
              const n = Math.round(Number(val));
              return digitStyle === "bn" ? toBanglaDigits(n) : String(n);
            }}
          />
          <Tooltip
            formatter={(value, name) => {
              const minor = Math.round(Number(value ?? 0) * 100);
              const label =
                name === "income"
                  ? BN.transactions.typeIncome
                  : BN.transactions.typeExpense;
              return [
                formatMoney(minor, { currency, digitStyle, masked }),
                label,
              ];
            }}
          />
          <Legend
            formatter={(value) =>
              value === "income"
                ? BN.transactions.typeIncome
                : BN.transactions.typeExpense
            }
          />
          <Bar
            dataKey="income"
            name="income"
            fill="#0f766e"
            radius={[4, 4, 0, 0]}
          />
          <Bar
            dataKey="expense"
            name="expense"
            fill="#e11d48"
            radius={[4, 4, 0, 0]}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
