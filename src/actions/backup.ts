"use server";

import { revalidatePath } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { withUserDb } from "@/dal/context";
import { restoreUserBackupJson } from "@/dal/backup";
import { accounts, auditLog, settings, transactions } from "@/db/schema";
import { USER_LIMITS } from "@/domain/limits";
import { convertToBaseMinor, RATE_SCALE } from "@/domain/money";
import { BN } from "@/i18n/bn";
import type { ActionResult } from "./accounts";

export async function restoreBackupAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const jsonText = formData.get("backupJson");
  if (typeof jsonText !== "string" || jsonText.trim().length === 0) {
    return { status: "error", message: "ব্যাকআপ ফাইল নির্বাচন করুন।" };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(jsonText);
  } catch {
    return { status: "error", message: "সঠিক JSON ব্যাকআপ ফাইল নয়।" };
  }

  try {
    const res = await restoreUserBackupJson(parsedJson);
    revalidatePath("/dashboard");
    revalidatePath("/accounts");
    revalidatePath("/categories");
    revalidatePath("/transactions");
    revalidatePath("/loans");
    revalidatePath("/budgets");
    revalidatePath("/goals");
    revalidatePath("/reports");
    return {
      status: "success",
      message: `ব্যাকআপ রিস্টোর সফল হয়েছে (${res.counts.accounts} অ্যাকাউন্ট, ${res.counts.transactions} লেনদেন)।`,
    };
  } catch {
    return {
      status: "error",
      message: "ব্যাকআপ ফাইলের ফরম্যাট সঠিক নয় বা রিস্টোর ব্যর্থ হয়েছে।",
    };
  }
}

const csvImportRowSchema = z.object({
  dhakaDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  type: z.enum(["income", "expense"]),
  amountMinor: z.number().int().positive(),
  note: z.string().max(250).default(""),
});

export async function importCsvTransactionsAction(input: {
  accountId: string;
  rows: Array<{
    dhakaDate: string;
    type: "income" | "expense";
    amountMinor: number;
    note: string;
  }>;
}): Promise<ActionResult> {
  const accCheck = z.string().uuid().safeParse(input.accountId);
  const rowsCheck = z
    .array(csvImportRowSchema)
    .min(1)
    .max(USER_LIMITS.maxCsvImportRows)
    .safeParse(input.rows);

  if (!accCheck.success || !rowsCheck.success) {
    return { status: "error", message: "ইমপোর্ট ডেটা সঠিক নয়।" };
  }

  try {
    const summary = await withUserDb(async (tx, userId) => {
      const account = (
        await tx
          .select()
          .from(accounts)
          .where(
            and(eq(accounts.userId, userId), eq(accounts.id, accCheck.data)),
          )
          .limit(1)
      )[0];

      if (!account) {
        throw new Error("Account not found.");
      }

      const userSettings = (
        await tx
          .select()
          .from(settings)
          .where(eq(settings.userId, userId))
          .limit(1)
      )[0];
      const mainCurrency = userSettings?.mainCurrency ?? "BDT";
      const usdRate = userSettings?.defaultUsdRateMicros ?? 120_000_000;
      let rateMicros = RATE_SCALE;
      if (account.currency !== mainCurrency) {
        rateMicros =
          account.currency === "USD" && mainCurrency === "BDT"
            ? usdRate
            : Math.max(1, Math.round((RATE_SCALE * RATE_SCALE) / usdRate));
      }

      // Fetch existing transactions on this account for duplicate detection
      const existingRows = await tx
        .select({
          dhakaDate: transactions.dhakaDate,
          signedAmountMinor: transactions.signedAmountMinor,
          note: transactions.note,
        })
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            eq(transactions.accountId, account.id),
            isNull(transactions.deletedAt),
          ),
        );

      const seenFingerprints = new Set(
        existingRows.map(
          (e) => `${e.dhakaDate}|${e.signedAmountMinor}|${(e.note ?? "").trim()}`,
        ),
      );

      let imported = 0;
      let skippedDuplicates = 0;

      for (const r of rowsCheck.data) {
        const signedMinor =
          r.type === "expense" ? -r.amountMinor : r.amountMinor;
        const fp = `${r.dhakaDate}|${signedMinor}|${r.note.trim()}`;
        if (seenFingerprints.has(fp)) {
          skippedDuplicates += 1;
          continue;
        }
        seenFingerprints.add(fp);

        const [created] = await tx
          .insert(transactions)
          .values({
            userId,
            type: r.type,
            accountId: account.id,
            signedAmountMinor: signedMinor,
            currency: account.currency,
            exchangeRateMicros: rateMicros,
            baseAmountMinor: convertToBaseMinor(signedMinor, rateMicros),
            occurredAt: new Date(`${r.dhakaDate}T12:00:00+06:00`),
            dhakaDate: r.dhakaDate,
            note: r.note.trim() || null,
          })
          .returning();

        if (created) {
          imported += 1;
          await tx.insert(auditLog).values({
            userId,
            entityType: "transaction",
            entityId: created.id,
            action: "create",
            beforeJson: null,
            afterJson: created,
          });
        }
      }

      return { imported, skippedDuplicates };
    });

    revalidatePath("/transactions");
    revalidatePath("/accounts");
    revalidatePath("/dashboard");
    return {
      status: "success",
      message: `${summary.imported}টি লেনদেন ইমপোর্ট হয়েছে (${summary.skippedDuplicates}টি ডুপ্লিকেট বাদ দেওয়া হয়েছে)।`,
    };
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }
}
