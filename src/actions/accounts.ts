"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  createAccount,
  reconcileAccountBalance,
  setAccountArchived,
  updateAccount,
} from "@/dal/accounts";
import { parseMoneyInputToMinor } from "@/domain/format";
import { getDhakaDateString } from "@/domain/timezone";
import { BN } from "@/i18n/bn";

export interface ActionResult {
  status: "idle" | "success" | "error";
  message?: string;
}

const ACCOUNT_TYPES = [
  "cash",
  "bank",
  "bkash",
  "nagad",
  "rocket",
  "payoneer",
  "binance",
  "savings",
  "credit_card",
] as const;

const CURRENCIES = ["BDT", "USD"] as const;

const createAccountSchema = z.object({
  name: z.string().trim().min(1, "অ্যাকাউন্টের নাম লিখুন।").max(80),
  type: z.enum(ACCOUNT_TYPES),
  currency: z.enum(CURRENCIES),
  openingBalanceRaw: z.string().default("0"),
  openingDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "সঠিক তারিখ দিন।")
    .optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
});

const updateAccountSchema = z.object({
  accountId: z.string().uuid(),
  name: z.string().trim().min(1, "অ্যাকাউন্টের নাম লিখুন।").max(80),
  type: z.enum(ACCOUNT_TYPES),
  openingBalanceRaw: z.string().default("0"),
  openingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "সঠিক তারিখ দিন।"),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
});

const reconcileSchema = z.object({
  accountId: z.string().uuid(),
  accountType: z.enum(ACCOUNT_TYPES),
  realBalanceRaw: z.string().min(1, "বাস্তব ব্যালেন্স লিখুন।"),
  note: z.string().trim().max(200).optional(),
});

export async function createAccountAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = createAccountSchema.safeParse({
    name: formData.get("name"),
    type: formData.get("type"),
    currency: formData.get("currency"),
    openingBalanceRaw: formData.get("openingBalance") || "0",
    openingDate: formData.get("openingDate") || getDhakaDateString(),
    color: formData.get("color") || "#0f766e",
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? BN.auth.genericError,
    };
  }

  const parsedMinor = parseMoneyInputToMinor(parsed.data.openingBalanceRaw);
  if (parsedMinor === null) {
    return { status: "error", message: "সঠিক পরিমাণ লিখুন।" };
  }

  // Credit card dues entered as positive owed amount are stored as negative liability
  const openingBalanceMinor =
    parsed.data.type === "credit_card" ? -Math.abs(parsedMinor) : parsedMinor;

  try {
    await createAccount({
      name: parsed.data.name,
      type: parsed.data.type,
      currency: parsed.data.currency,
      openingBalanceMinor,
      openingDate: parsed.data.openingDate ?? getDhakaDateString(),
      color: parsed.data.color,
    });

    revalidatePath("/accounts");
    revalidatePath("/dashboard");
    return { status: "success", message: "অ্যাকাউন্ট যোগ করা হয়েছে।" };
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }
}

export async function updateAccountAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = updateAccountSchema.safeParse({
    accountId: formData.get("accountId"),
    name: formData.get("name"),
    type: formData.get("type"),
    openingBalanceRaw: formData.get("openingBalance") || "0",
    openingDate: formData.get("openingDate"),
    color: formData.get("color") || "#0f766e",
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? BN.auth.genericError,
    };
  }

  const parsedMinor = parseMoneyInputToMinor(parsed.data.openingBalanceRaw);
  if (parsedMinor === null) {
    return { status: "error", message: "সঠিক পরিমাণ লিখুন।" };
  }

  const openingBalanceMinor =
    parsed.data.type === "credit_card" ? -Math.abs(parsedMinor) : parsedMinor;

  try {
    const updated = await updateAccount(parsed.data.accountId, {
      name: parsed.data.name,
      type: parsed.data.type,
      openingBalanceMinor,
      openingDate: parsed.data.openingDate,
      color: parsed.data.color,
    });

    if (!updated) {
      return { status: "error", message: BN.accounts.notFound };
    }

    revalidatePath("/accounts");
    revalidatePath(`/accounts/${parsed.data.accountId}`);
    revalidatePath("/dashboard");
    return { status: "success", message: "অ্যাকাউন্ট আপডেট হয়েছে।" };
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }
}

export async function toggleAccountArchiveAction(
  accountId: string,
  isArchived: boolean,
): Promise<ActionResult> {
  const idParsed = z.string().uuid().safeParse(accountId);
  if (!idParsed.success) {
    return { status: "error", message: BN.accounts.notFound };
  }

  try {
    const updated = await setAccountArchived(idParsed.data, isArchived);
    if (!updated) {
      return { status: "error", message: BN.accounts.notFound };
    }
    revalidatePath("/accounts");
    revalidatePath(`/accounts/${idParsed.data}`);
    revalidatePath("/dashboard");
    return {
      status: "success",
      message: isArchived
        ? "অ্যাকাউন্ট আর্কাইভ করা হয়েছে।"
        : "অ্যাকাউন্ট পুনরায় চালু করা হয়েছে।",
    };
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }
}

export async function reconcileAccountAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = reconcileSchema.safeParse({
    accountId: formData.get("accountId"),
    accountType: formData.get("accountType"),
    realBalanceRaw: formData.get("realBalance"),
    note: formData.get("note") || undefined,
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? BN.auth.genericError,
    };
  }

  const parsedMinor = parseMoneyInputToMinor(parsed.data.realBalanceRaw);
  if (parsedMinor === null) {
    return { status: "error", message: "সঠিক পরিমাণ লিখুন।" };
  }

  // For credit card, user enters real owed due (positive) -> stored as negative liability
  const realBalanceMinor =
    parsed.data.accountType === "credit_card"
      ? -Math.abs(parsedMinor)
      : parsedMinor;

  try {
    const result = await reconcileAccountBalance({
      accountId: parsed.data.accountId,
      realBalanceMinor,
      note: parsed.data.note,
    });

    if (!result.found) {
      return { status: "error", message: BN.accounts.notFound };
    }
    if (!result.adjusted) {
      return { status: "success", message: BN.accounts.reconcileAlreadyMatched };
    }

    revalidatePath("/accounts");
    revalidatePath(`/accounts/${parsed.data.accountId}`);
    revalidatePath("/dashboard");
    return {
      status: "success",
      message: "ব্যালেন্স মিলানো হয়েছে এবং অ্যাডজাস্টমেন্ট লেনদেন সংরক্ষিত হয়েছে।",
    };
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }
}
