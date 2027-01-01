import { NextResponse, type NextRequest } from "next/server";
import type { AuthenticatedUser } from "@/dal/context";
import { getInsights } from "@/dal/insights";
import {
  listActiveUsersForReminders,
  listPushSubscriptions,
  removePushSubscriptions,
} from "@/dal/push";
import { toBanglaDigits } from "@/domain/format";
import { pickPushReminders, type Reminder } from "@/domain/insights";
import { BN } from "@/i18n/bn";
import { getPushPublicKey, sendPush } from "@/lib/push";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const USERS_AT_ONCE = 5;
const MAX_LINES = 4;

/** Amounts are left out because notifications show on the lock screen. */
function reminderLine(r: Reminder): string {
  const detail =
    r.kind === "budget"
      ? BN.insights.budgetUsed(toBanglaDigits(r.percentUsed))
      : BN.insights.due(r.daysUntil, toBanglaDigits(Math.abs(r.daysUntil)));
  return `${BN.insights.reminderTitle(r.kind, r.title)}: ${detail}`;
}

async function remindUser(user: AuthenticatedUser): Promise<number> {
  const devices = await listPushSubscriptions(user);
  if (devices.length === 0) return 0;

  const due = pickPushReminders((await getInsights(user)).reminders);
  if (due.length === 0) return 0;

  const lines = due.slice(0, MAX_LINES).map(reminderLine);
  if (due.length > MAX_LINES) {
    lines.push(
      BN.insights.moreReminders(toBanglaDigits(due.length - MAX_LINES)),
    );
  }

  let sent = 0;
  for (const device of devices) {
    const result = await sendPush(device, {
      title: BN.app.name,
      body: lines.join("\n"),
      url: "/dashboard",
    });
    if (result === "sent") sent += 1;
    if (result === "gone") await removePushSubscriptions(device.endpoint, user);
  }
  return sent;
}

/** Vercel Cron calls this once a day with GET. */
export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (
    !cronSecret ||
    request.headers.get("authorization") !== `Bearer ${cronSecret}`
  ) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!getPushPublicKey()) {
    return NextResponse.json({ ok: true, configured: false });
  }

  const activeUsers = await listActiveUsersForReminders();
  let sent = 0;
  let failedUsers = 0;
  for (let i = 0; i < activeUsers.length; i += USERS_AT_ONCE) {
    const results = await Promise.allSettled(
      activeUsers.slice(i, i + USERS_AT_ONCE).map(remindUser),
    );
    for (const r of results) {
      if (r.status === "fulfilled") sent += r.value;
      else {
        failedUsers += 1;
        // Query errors carry private values, so only name the kind of error.
        const error = r.reason as Error & { cause?: { code?: string } };
        console.error("Reminders failed:", error.name, error.cause?.code);
      }
    }
  }

  return NextResponse.json(
    { ok: failedUsers === 0, sent, failedUsers },
    { status: failedUsers === 0 ? 200 : 500 },
  );
}
