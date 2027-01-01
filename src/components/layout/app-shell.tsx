"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeftRight,
  BarChart3,
  Calculator,
  HandCoins,
  Home,
  LogOut,
  Menu,
  PiggyBank,
  Plus,
  Repeat,
  Settings,
  Tags,
  Target,
  Wallet,
} from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { DraftOutbox } from "@/components/transactions/draft-outbox";
import { Button } from "@/components/ui/button";
import { logoutAction } from "@/actions/auth";
import { BN } from "@/i18n/bn";
import { loadDrafts } from "@/lib/drafts";
import { turnPushOff } from "@/lib/push-client";
import { cn } from "@/lib/utils";

interface AppShellProps {
  userId: string;
  userName: string;
  userEmail: string;
  children: ReactNode;
}

interface NavItem {
  label: string;
  href: string;
  icon: typeof Home;
  available: boolean;
  isPrimaryAction?: boolean;
}

const MOBILE_NAV_ITEMS: NavItem[] = [
  { label: BN.nav.home, href: "/dashboard", icon: Home, available: true },
  {
    label: BN.nav.transactions,
    href: "/transactions",
    icon: ArrowLeftRight,
    available: true,
  },
  {
    label: BN.nav.quickAdd,
    href: "/transactions/new",
    icon: Plus,
    available: true,
    isPrimaryAction: true,
  },
  {
    label: BN.nav.reports,
    href: "/reports",
    icon: BarChart3,
    available: true,
  },
  { label: BN.nav.more, href: "/more", icon: Menu, available: true },
];

const DESKTOP_NAV_ITEMS: NavItem[] = [
  { label: BN.nav.home, href: "/dashboard", icon: Home, available: true },
  {
    label: BN.nav.transactions,
    href: "/transactions",
    icon: ArrowLeftRight,
    available: true,
  },
  {
    label: BN.nav.accounts,
    href: "/accounts",
    icon: Wallet,
    available: true,
  },
  {
    label: BN.nav.loans,
    href: "/loans",
    icon: HandCoins,
    available: true,
  },
  {
    label: BN.nav.budgets,
    href: "/budgets",
    icon: PiggyBank,
    available: true,
  },
  {
    label: BN.nav.recurring,
    href: "/recurring",
    icon: Repeat,
    available: true,
  },
  {
    label: BN.nav.goals,
    href: "/goals",
    icon: Target,
    available: true,
  },
  {
    label: BN.calculators.title,
    href: "/calculators",
    icon: Calculator,
    available: true,
  },
  {
    label: BN.nav.categories,
    href: "/categories",
    icon: Tags,
    available: true,
  },
  {
    label: BN.nav.reports,
    href: "/reports",
    icon: BarChart3,
    available: true,
  },
  {
    label: BN.nav.settings,
    href: "/settings",
    icon: Settings,
    available: true,
  },
];

export function AppShell({ userId, userName, userEmail, children }: AppShellProps) {
  const pathname = usePathname();

  async function handleLogout() {
    // Logout clears this device, including drafts that were never sent.
    if (
      loadDrafts(userId).length > 0 &&
      !window.confirm(BN.drafts.confirmLogout)
    ) {
      return;
    }
    await turnPushOff();
    try {
      window.localStorage.clear();
      window.sessionStorage.clear();
    } catch {
      // Ignore storage access errors
    }
    await logoutAction();
  }

  return (
    <div className="flex min-h-screen bg-background">
      {/* Desktop Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-border bg-card md:flex">
        <div className="flex h-16 items-center gap-2.5 border-b border-border px-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Wallet className="h-5 w-5" aria-hidden="true" />
          </div>
          <span className="text-lg font-bold tracking-tight">
            {BN.app.name}
          </span>
        </div>

        <div className="p-3 pb-1">
          <Button asChild className="w-full">
            <Link href="/transactions/new">
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{BN.transactions.quickAddTitle}</span>
            </Link>
          </Button>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="মূল মেনু">
          {DESKTOP_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              pathname === item.href || pathname.startsWith(`${item.href}/`);

            if (!item.available) {
              return (
                <div
                  key={item.href}
                  aria-disabled="true"
                  title={BN.dashboard.comingInNextPhase}
                  className="flex min-h-[44px] items-center gap-3 rounded-lg px-3 text-sm font-medium text-muted-foreground/50 select-none"
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  <span>{item.label}</span>
                </div>
              );
            }

            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex min-h-[44px] items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors",
                  active
                    ? "bg-primary/10 text-primary"
                    : "text-foreground hover:bg-muted",
                )}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-border p-3">
          <div className="mb-2 px-2">
            <p className="truncate text-sm font-medium text-foreground">
              {userName}
            </p>
            <p className="truncate text-xs text-muted-foreground">
              {userEmail}
            </p>
          </div>
          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleLogout}
              className="flex-1 justify-start text-muted-foreground hover:text-destructive"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>{BN.app.logout}</span>
            </Button>
            <ThemeToggle />
          </div>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Top Bar */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-border bg-card/95 px-4 backdrop-blur-sm md:hidden">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Wallet className="h-4 w-4" aria-hidden="true" />
            </div>
            <span className="text-base font-bold">{BN.app.name}</span>
          </div>
          <div className="flex items-center gap-1">
            <ThemeToggle />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={BN.app.logout}
              onClick={handleLogout}
            >
              <LogOut className="h-5 w-5" aria-hidden="true" />
            </Button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 pb-24 md:px-8 md:pb-8">
          <DraftOutbox userId={userId} />
          {children}
        </main>

        {/* Mobile Bottom Navigation */}
        <nav
          aria-label="মোবাইল নেভিগেশন"
          className="fixed right-0 bottom-0 left-0 z-30 border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] shadow-lg backdrop-blur-md md:hidden"
        >
          <div className="mx-auto grid max-w-md grid-cols-5 items-center px-1 py-1.5">
            {MOBILE_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active =
                pathname === item.href || pathname.startsWith(`${item.href}/`);

              if (item.isPrimaryAction) {
                return (
                  <div
                    key={item.href}
                    className="flex items-center justify-center"
                  >
                    <Link
                      href={item.href}
                      aria-label={item.label}
                      className="flex h-11 w-11 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm transition-transform active:scale-95"
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </Link>
                  </div>
                );
              }

              if (!item.available) {
                return (
                  <div
                    key={item.href}
                    aria-disabled="true"
                    title={BN.dashboard.comingInNextPhase}
                    className="flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-muted-foreground/50 select-none"
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                    <span>{item.label}</span>
                  </div>
                );
              }

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium",
                    active ? "text-primary" : "text-muted-foreground",
                  )}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      </div>
    </div>
  );
}
