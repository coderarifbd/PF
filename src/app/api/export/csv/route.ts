import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { AuthAccessError, requireActiveUser } from "@/dal/context";
import { listTransactionsForCsvExport } from "@/dal/reports";

export const dynamic = "force-dynamic";

function csvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? "" : String(value);
  // Neutralize spreadsheet formula injection (=, +, -, @)
  const safe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
}

export async function GET(request: NextRequest) {
  let user;
  try {
    user = await requireActiveUser();
  } catch (error) {
    if (error instanceof AuthAccessError) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const sp = request.nextUrl.searchParams;
  const fromDate = sp.get("fromDate") || undefined;
  const toDate = sp.get("toDate") || undefined;
  const accountId = sp.get("accountId") || undefined;

  if (fromDate && !/^\d{4}-\d{2}-\d{2}$/.test(fromDate)) {
    return NextResponse.json({ error: "Invalid fromDate" }, { status: 400 });
  }
  if (toDate && !/^\d{4}-\d{2}-\d{2}$/.test(toDate)) {
    return NextResponse.json({ error: "Invalid toDate" }, { status: 400 });
  }
  if (accountId && !z.string().uuid().safeParse(accountId).success) {
    return NextResponse.json({ error: "Invalid accountId" }, { status: 400 });
  }

  const rows = await listTransactionsForCsvExport(
    { fromDate, toDate, accountId },
    user,
  );

  const header = [
    "Date (Dhaka)",
    "Type",
    "Account",
    "Category",
    "Person",
    "Amount",
    "Currency",
    "Base Amount",
    "Note",
  ]
    .map(csvCell)
    .join(",");

  const bodyLines = rows.map((r) =>
    [
      r.dhakaDate,
      r.type,
      r.accountName,
      r.categoryName ?? "",
      r.personName ?? "",
      (r.signedAmountMinor / 100).toFixed(2),
      r.currency,
      (r.baseAmountMinor / 100).toFixed(2),
      r.note ?? "",
    ]
      .map(csvCell)
      .join(","),
  );

  // UTF-8 BOM so Microsoft Excel opens Bangla characters properly
  const csvContent = `\uFEFF${header}\r\n${bodyLines.join("\r\n")}\r\n`;
  const filename = `amar-hisab-report-${fromDate ?? "all"}-to-${toDate ?? "all"}.csv`;

  return new NextResponse(csvContent, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
