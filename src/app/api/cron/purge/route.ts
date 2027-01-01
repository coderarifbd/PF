import { NextResponse, type NextRequest } from "next/server";
import { and, eq, isNotNull, lte } from "drizzle-orm";
import { getDb } from "@/db";
import { attachments, users } from "@/db/schema";
import { deletePrivateReceiptObject } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");

  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = getDb();
  const now = new Date();

  const expiredUsers = await db
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        isNotNull(users.deletedAt),
        isNotNull(users.purgeAfter),
        lte(users.purgeAfter, now),
      ),
    );

  let purgedCount = 0;
  for (const u of expiredUsers) {
    const userAttachments = await db
      .select({ storageKey: attachments.storageKey })
      .from(attachments)
      .where(eq(attachments.userId, u.id));

    for (const att of userAttachments) {
      await deletePrivateReceiptObject(att.storageKey);
    }

    await db.delete(users).where(eq(users.id, u.id));
    purgedCount += 1;
  }

  return NextResponse.json({ ok: true, purgedCount });
}
