import type { Metadata } from "next";
import Link from "next/link";
import {
  Calculator,
  ChevronRight,
  HandCoins,
  PiggyBank,
  Repeat,
  Settings,
  Tags,
  Target,
  Trash2,
  Wallet,
} from "lucide-react";
import { requireActiveUser } from "@/dal/context";
import { BN } from "@/i18n/bn";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: BN.more.title,
  robots: { index: false, follow: false },
};

export default async function MorePage() {
  await requireActiveUser();

  const items = [
    {
      href: "/accounts",
      title: BN.nav.accounts,
      subtitle: BN.accounts.subtitle,
      icon: Wallet,
    },
    {
      href: "/loans",
      title: BN.nav.loans,
      subtitle: BN.loans.subtitle,
      icon: HandCoins,
    },
    {
      href: "/budgets",
      title: BN.nav.budgets,
      subtitle: BN.budgets.subtitle,
      icon: PiggyBank,
    },
    {
      href: "/recurring",
      title: BN.nav.recurring,
      subtitle: BN.recurring.subtitle,
      icon: Repeat,
    },
    {
      href: "/goals",
      title: BN.nav.goals,
      subtitle: BN.goals.subtitle,
      icon: Target,
    },
    {
      href: "/categories",
      title: BN.nav.categories,
      subtitle: BN.categories.subtitle,
      icon: Tags,
    },
    {
      href: "/calculators",
      title: BN.calculators.title,
      subtitle: BN.calculators.subtitle,
      icon: Calculator,
    },
    {
      href: "/transactions/trash",
      title: BN.transactions.trashTitle,
      subtitle: BN.transactions.trashSubtitle,
      icon: Trash2,
    },
    {
      href: "/settings",
      title: BN.nav.settings,
      subtitle: "প্রোফাইল, ব্যাকআপ, CSV ইমপোর্ট ও নিরাপত্তা",
      icon: Settings,
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          {BN.more.title}
        </h1>
        <p className="text-sm text-muted-foreground">{BN.more.subtitle}</p>
      </div>

      <div className="space-y-3">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className="flex min-h-[68px] items-center justify-between rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40 hover:bg-muted/30"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <p className="font-semibold text-foreground">{item.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {item.subtitle}
                  </p>
                </div>
              </div>
              <ChevronRight className="h-5 w-5 text-muted-foreground" />
            </Link>
          );
        })}
      </div>
    </div>
  );
}
