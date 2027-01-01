import { NextResponse } from "next/server";
import { requireActiveUser } from "@/dal/context";
import { exportUserBackupJson } from "@/dal/backup";
import { getDhakaDateString } from "@/domain/timezone";

export const dynamic = "force-dynamic";

export async function GET() {
  let user;
  try {
    user = await requireActiveUser();
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const backup = await exportUserBackupJson(user);
  const filename = `amar-hisab-backup-${getDhakaDateString()}.json`;

  return new NextResponse(JSON.stringify(backup, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
