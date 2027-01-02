import { NextResponse, type NextRequest } from "next/server";
import { purgeExpiredUsers } from "@/dal/purge";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Leaves room for the account in progress to finish before maxDuration. */
const TIME_BUDGET_MS = 40_000;

/** Vercel Cron calls this once a day with GET. */
export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (
    !cronSecret ||
    request.headers.get("authorization") !== `Bearer ${cronSecret}`
  ) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await purgeExpiredUsers({ timeBudgetMs: TIME_BUDGET_MS });
  const ok = result.failedCount === 0;
  return NextResponse.json({ ok, ...result }, { status: ok ? 200 : 500 });
}
