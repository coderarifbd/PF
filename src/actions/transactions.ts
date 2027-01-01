"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  createSingleTransaction,
  createTransferTransaction,
  permanentlyDeleteTransaction,
  restoreTransaction,
  softDeleteTransaction,
  updateSingleTransaction,
} from "@/dal/transactions";
import { parseMoneyInputToMinor } from "@/domain/format";
import { parseExchangeRateToMicros } from "@/domain/money";
import { getDhakaDateString } from "@/domain/timezone";
import { BN } from "@/i18n/bn";

export interface TxActionResult {
  status: "idle" | "success" | "error";
  message?: string;
  transactionId?: string;
  /** The same SMS was already added earlier */
  duplicate?: boolean;
}

const createTxSchema = z.object({
  mode: z.enum(["expense", "income", "transfer"]),
  accountId: z.string().uuid("সঠিক অ্যাকাউন্ট নির্বাচন করুন।"),
  toAccountId: z.string().uuid().optional().or(z.literal("")),
  categoryId: z.string().uuid().optional().or(z.literal("")),
  amountRaw: z.string().min(1, "টাকার পরিমাণ লিখুন।"),
  receivedAmountRaw: z.string().optional().or(z.literal("")),
  feeRaw: z.string().optional().or(z.literal("")),
  rateRaw: z.string().optional().or(z.literal("")),
  dhakaDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "সঠিক তারিখ দিন।")
    .default(getDhakaDateString()),
  note: z.string().trim().max(300).optional(),
  tagsRaw: z.string().max(200).optional(),
  idempotencyKey: z.string().min(8).max(128).optional(),
});

const updateTxSchema = z.object({
  transactionId: z.string().uuid(),
  accountId: z.string().uuid("সঠিক অ্যাকাউন্ট নির্বাচন করুন।"),
  categoryId: z.string().uuid().optional().or(z.literal("")),
  amountRaw: z.string().min(1, "টাকার পরিমাণ লিখুন।"),
  rateRaw: z.string().optional().or(z.literal("")),
  dhakaDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "সঠিক তারিখ দিন।"),
  note: z.string().trim().max(300).optional(),
  tagsRaw: z.string().max(200).optional(),
});

/** Entries filled from an SMS use its transaction ID as the idempotency key. */
const isSmsKey = (key?: string) => key?.startsWith("trx:") ?? false;

const SMS_ALREADY_ADDED: TxActionResult = {
  status: "error",
  duplicate: true,
  message: BN.transactions.smsAlreadyAdded,
};

function parseTags(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export async function createTransactionAction(
  _prev: TxActionResult,
  formData: FormData,
): Promise<TxActionResult> {
  const parsed = createTxSchema.safeParse({
    mode: formData.get("mode") || "expense",
    accountId: formData.get("accountId"),
    toAccountId: formData.get("toAccountId") || "",
    categoryId: formData.get("categoryId") || "",
    amountRaw: formData.get("amount"),
    receivedAmountRaw: formData.get("receivedAmount") || "",
    feeRaw: formData.get("fee") || "",
    rateRaw: formData.get("exchangeRate") || "",
    dhakaDate: formData.get("dhakaDate") || getDhakaDateString(),
    note: formData.get("note") || undefined,
    tagsRaw: formData.get("tags") || undefined,
    idempotencyKey: formData.get("idempotencyKey") || undefined,
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? BN.auth.genericError,
    };
  }

  const amountMinor = parseMoneyInputToMinor(parsed.data.amountRaw);
  if (amountMinor === null || amountMinor <= 0) {
    return { status: "error", message: "শূন্যের বেশি সঠিক পরিমাণ লিখুন।" };
  }

  try {
    if (parsed.data.mode === "transfer") {
      if (!parsed.data.toAccountId) {
        return {
          status: "error",
          message: "গন্তব্য অ্যাকাউন্ট নির্বাচন করুন।",
        };
      }
      if (parsed.data.accountId === parsed.data.toAccountId) {
        return {
          status: "error",
          message: BN.transactions.sameAccountTransferError,
        };
      }

      const receivedMinor = parsed.data.receivedAmountRaw
        ? parseMoneyInputToMinor(parsed.data.receivedAmountRaw)
        : amountMinor;

      if (receivedMinor === null || receivedMinor <= 0) {
        return { status: "error", message: "প্রাপ্ত পরিমাণ সঠিক নয়।" };
      }

      const feeMinor = parsed.data.feeRaw
        ? parseMoneyInputToMinor(parsed.data.feeRaw)
        : 0;
      if (feeMinor === null || feeMinor < 0) {
        return { status: "error", message: "ট্রান্সফার ফি সঠিক নয়।" };
      }

      const transfer = await createTransferTransaction({
        fromAccountId: parsed.data.accountId,
        toAccountId: parsed.data.toAccountId,
        sentAmountMinor: amountMinor,
        receivedAmountMinor: receivedMinor,
        feeMinor,
        dhakaDate: parsed.data.dhakaDate,
        note: parsed.data.note,
        idempotencyKey: parsed.data.idempotencyKey,
      });
      if (transfer.deduplicated && isSmsKey(parsed.data.idempotencyKey)) {
        return SMS_ALREADY_ADDED;
      }

      revalidatePath("/transactions");
      revalidatePath("/accounts");
      revalidatePath("/dashboard");
      return { status: "success", message: BN.transactions.savedSuccess };
    }

    let exchangeRateMicros: number | undefined;
    if (parsed.data.rateRaw && parsed.data.rateRaw.trim().length > 0) {
      const rate = parseExchangeRateToMicros(parsed.data.rateRaw);
      if (!rate) {
        return { status: "error", message: "বিনিময় হার সঠিক নয়।" };
      }
      exchangeRateMicros = rate;
    }

    const res = await createSingleTransaction({
      type: parsed.data.mode,
      accountId: parsed.data.accountId,
      categoryId: parsed.data.categoryId || null,
      amountMinor,
      dhakaDate: parsed.data.dhakaDate,
      exchangeRateMicros,
      note: parsed.data.note,
      tagNames: parseTags(parsed.data.tagsRaw),
      idempotencyKey: parsed.data.idempotencyKey,
    });
    if (res.deduplicated && isSmsKey(parsed.data.idempotencyKey)) {
      return SMS_ALREADY_ADDED;
    }

    revalidatePath("/transactions");
    revalidatePath("/accounts");
    revalidatePath("/dashboard");
    return {
      status: "success",
      message: BN.transactions.savedSuccess,
      transactionId: res.transaction.id,
    };
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }
}

export async function updateTransactionAction(
  _prev: TxActionResult,
  formData: FormData,
): Promise<TxActionResult> {
  const parsed = updateTxSchema.safeParse({
    transactionId: formData.get("transactionId"),
    accountId: formData.get("accountId"),
    categoryId: formData.get("categoryId") || "",
    amountRaw: formData.get("amount"),
    rateRaw: formData.get("exchangeRate") || "",
    dhakaDate: formData.get("dhakaDate"),
    note: formData.get("note") || undefined,
    tagsRaw: formData.get("tags") || undefined,
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? BN.auth.genericError,
    };
  }

  const amountMinor = parseMoneyInputToMinor(parsed.data.amountRaw);
  if (amountMinor === null || amountMinor <= 0) {
    return { status: "error", message: "শূন্যের বেশি সঠিক পরিমাণ লিখুন।" };
  }

  let exchangeRateMicros: number | undefined;
  if (parsed.data.rateRaw && parsed.data.rateRaw.trim().length > 0) {
    const rate = parseExchangeRateToMicros(parsed.data.rateRaw);
    if (!rate) {
      return { status: "error", message: "বিনিময় হার সঠিক নয়।" };
    }
    exchangeRateMicros = rate;
  }

  try {
    const updated = await updateSingleTransaction(parsed.data.transactionId, {
      accountId: parsed.data.accountId,
      categoryId: parsed.data.categoryId || null,
      amountMinor,
      dhakaDate: parsed.data.dhakaDate,
      exchangeRateMicros,
      note: parsed.data.note,
      tagNames: parseTags(parsed.data.tagsRaw),
    });

    if (!updated) {
      return { status: "error", message: BN.transactions.notFound };
    }

    revalidatePath("/transactions");
    revalidatePath("/accounts");
    revalidatePath("/dashboard");
    return { status: "success", message: BN.transactions.updatedSuccess };
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }
}

export async function softDeleteTransactionAction(
  transactionId: string,
): Promise<TxActionResult> {
  const id = z.string().uuid().safeParse(transactionId);
  if (!id.success) {
    return { status: "error", message: BN.transactions.notFound };
  }

  try {
    const res = await softDeleteTransaction(id.data);
    if (!res.ok) {
      return { status: "error", message: BN.transactions.notFound };
    }
    revalidatePath("/transactions");
    revalidatePath("/transactions/trash");
    revalidatePath("/accounts");
    revalidatePath("/dashboard");
    return {
      status: "success",
      message: BN.transactions.deletedSuccess,
      transactionId: id.data,
    };
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }
}

export async function restoreTransactionAction(
  transactionId: string,
): Promise<TxActionResult> {
  const id = z.string().uuid().safeParse(transactionId);
  if (!id.success) {
    return { status: "error", message: BN.transactions.notFound };
  }

  try {
    const res = await restoreTransaction(id.data);
    if (!res.ok) {
      return {
        status: "error",
        message:
          res.reason === "LOAN_DELETED"
            ? BN.transactions.restoreLoanDeleted
            : res.reason === "LOAN_OVERPAID"
              ? BN.transactions.restoreLoanOverpaid
              : BN.transactions.notFound,
      };
    }
    revalidatePath("/transactions");
    revalidatePath("/transactions/trash");
    revalidatePath("/accounts");
    revalidatePath("/dashboard");
    return { status: "success", message: BN.transactions.restoredSuccess };
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }
}

export async function permanentlyDeleteTransactionAction(
  transactionId: string,
): Promise<TxActionResult> {
  const id = z.string().uuid().safeParse(transactionId);
  if (!id.success) {
    return { status: "error", message: BN.transactions.notFound };
  }

  try {
    const res = await permanentlyDeleteTransaction(id.data);
    if (!res.ok) {
      return { status: "error", message: BN.transactions.notFound };
    }
    revalidatePath("/transactions/trash");
    return { status: "success", message: BN.transactions.purgedSuccess };
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }
}
