"use client";

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import type { DashboardCategorySlice } from "@/dal/dashboard";
import {
  formatMoney,
  toBanglaDigits,
  type CurrencyCode,
  type DigitStyle,
} from "@/domain/format";
import { BN } from "@/i18n/bn";

export function CategoryExpenseChart({
  data,
  currency,
  digitStyle,
  masked,
}: {
  data: DashboardCategorySlice[];
  currency: CurrencyCode;
  digitStyle: DigitStyle;
  masked: boolean;
}) {
  if (data.length === 0) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        {BN.dashboard.categoryChartEmpty}
      </p>
    );
  }

  const totalMinor = data.reduce((sum, d) => sum + d.amountBaseMinor, 0);
  const chartData = data.slice(0, 8).map((item) => ({
    name: item.name,
    value: item.amountBaseMinor,
    color: item.color,
  }));

  return (
    <div className="grid gap-4 sm:grid-cols-2 sm:items-center">
      <div className="h-52 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={chartData}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius={48}
              outerRadius={80}
              paddingAngle={2}
            >
              {chartData.map((entry) => (
                <Cell key={entry.name} fill={entry.color} />
              ))}
            </Pie>
            <Tooltip
              formatter={(value) =>
                formatMoney(Number(value ?? 0), {
                  currency,
                  digitStyle,
                  masked,
                })
              }
            />
          </PieChart>
        </ResponsiveContainer>
      </div>

      <ul className="space-y-2 text-sm">
        {data.slice(0, 6).map((item) => {
          const pct =
            totalMinor > 0
              ? Math.round((item.amountBaseMinor / totalMinor) * 100)
              : 0;
          const pctStr =
            digitStyle === "bn" ? `${toBanglaDigits(pct)}%` : `${pct}%`;

          return (
            <li
              key={item.categoryId ?? item.name}
              className="flex items-center justify-between gap-2"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="h-3 w-3 shrink-0 rounded-full"
                  style={{ backgroundColor: item.color }}
                  aria-hidden="true"
                />
                <span className="truncate text-foreground">{item.name}</span>
              </div>
              <div className="shrink-0 text-right tabular-nums">
                <span className="font-semibold text-foreground">
                  {formatMoney(item.amountBaseMinor, {
                    currency,
                    digitStyle,
                    masked,
                  })}
                </span>
                <span className="ml-1.5 text-xs text-muted-foreground">
                  ({pctStr})
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
