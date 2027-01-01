import { BN } from "@/i18n/bn";

export default function AppLoading() {
  return (
    <div className="space-y-4 py-8" role="status" aria-live="polite">
      <div className="h-8 w-48 animate-pulse rounded-lg bg-muted" />
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="h-28 animate-pulse rounded-xl bg-muted" />
        <div className="h-28 animate-pulse rounded-xl bg-muted" />
        <div className="h-28 animate-pulse rounded-xl bg-muted" />
      </div>
      <p className="text-sm text-muted-foreground">{BN.app.loading}</p>
    </div>
  );
}
