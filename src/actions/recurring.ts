"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  createRecurringRule,
  deleteRecurringRule,
  processRecurringOccurrence,
  toggleRecurringRuleActive,
  updateRecurringRule,
} from "@/dal/recurring";
import { parseMoneyInputToMinor } from "@/domain/format";
import { getDhakaDateString } from "@/domain/timezone";
import { BN } from "@/i18n/bn";
import type { ActionResult } from "./accounts";

const createRuleSchema = z.object({
  title: z.string().trim().min(1, "শিরোনাম লিখুন।").max(80),
  type: z.enum(["expense", "income", "transfer"]),
  accountId: z.string().uuid("অ্যাকাউন্ট নির্বাচন করুন।"),
  toAccountId: z.string().uuid().optional().or(z.literal("")),
  categoryId: z.string().uuid().optional().or(z.literal("")),
  amountRaw: z.string().min(1, "পরিমাণ লিখুন।"),
  frequency: z.enum(["daily", "weekly", "monthly", "yearly"]),
  nextDueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .default(getDhakaDateString()),
  note: z.string().trim().max(200).optional(),
});

const processDueSchema = z.object({
  ruleId: z.string().uuid(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  action: z.enum(["confirm", "skip"]),
  amountRaw: z.string().optional(),
});

type ParsedRule =
  | { ok: false; message: string }
  | {
      ok: true;
      rule: Omit<z.infer<typeof createRuleSchema>, "amountRaw"> & {
        amountMinor: number;
      };
    };

function parseRuleForm(formData: FormData): ParsedRule {
  const parsed = createRuleSchema.safeParse({
    title: formData.get("title"),
    type: formData.get("type") || "expense",
    accountId: formData.get("accountId"),
    toAccountId: formData.get("toAccountId") || "",
    categoryId: formData.get("categoryId") || "",
    amountRaw: formData.get("amount"),
    frequency: formData.get("frequency") || "monthly",
    nextDueDate: formData.get("nextDueDate") || getDhakaDateString(),
    note: formData.get("note") || undefined,
  });

  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? BN.auth.genericError,
    };
  }

  const { amountRaw, ...rest } = parsed.data;
  const amountMinor = parseMoneyInputToMinor(amountRaw);
  if (amountMinor === null || amountMinor <= 0) {
    return { ok: false, message: "শূন্যের বেশি সঠিক পরিমাণ লিখুন।" };
  }
  return { ok: true, rule: { ...rest, amountMinor } };
}

export async function createRecurringRuleAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = parseRuleForm(formData);
  if (!parsed.ok) return { status: "error", message: parsed.message };

  try {
    const res = await createRecurringRule(parsed.rule);
    if (!res.ok) {
      return { status: "error", message: BN.recurring.invalidRefs };
    }
    revalidatePath("/recurring");
    revalidatePath("/dashboard");
    return { status: "success", message: BN.recurring.savedRule };
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }
}

export async function updateRecurringRuleAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const id = z.string().uuid().safeParse(formData.get("ruleId"));
  if (!id.success) return { status: "error", message: BN.auth.genericError };
  const parsed = parseRuleForm(formData);
  if (!parsed.ok) return { status: "error", message: parsed.message };

  try {
    const res = await updateRecurringRule(id.data, parsed.rule);
    if (!res.ok) {
      const messages = {
        NOT_FOUND: BN.auth.genericError,
        INVALID_REFS: BN.recurring.invalidRefs,
        DATE_ALREADY_PROCESSED: BN.recurring.dateAlreadyProcessed,
      };
      return { status: "error", message: messages[res.reason] };
    }
    revalidatePath("/recurring");
    revalidatePath("/dashboard");
    return { status: "success", message: BN.recurring.updatedRule };
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }
}

export async function deleteRecurringRuleAction(
  ruleId: string,
): Promise<ActionResult> {
  const id = z.string().uuid().safeParse(ruleId);
  if (!id.success) return { status: "error", message: BN.auth.genericError };

  try {
    const res = await deleteRecurringRule(id.data);
    if (!res.ok) return { status: "error", message: BN.auth.genericError };
    revalidatePath("/recurring");
    revalidatePath("/dashboard");
    return { status: "success" };
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }
}

export async function processRecurringDueAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = processDueSchema.safeParse({
    ruleId: formData.get("ruleId"),
    dueDate: formData.get("dueDate"),
    action: formData.get("action"),
    amountRaw: formData.get("amount") || undefined,
  });

  if (!parsed.success) {
    return { status: "error", message: BN.auth.genericError };
  }

  let overrideAmountMinor: number | undefined;
  if (parsed.data.action === "confirm" && parsed.data.amountRaw) {
    const amt = parseMoneyInputToMinor(parsed.data.amountRaw);
    if (amt === null || amt <= 0) {
      return { status: "error", message: "শূন্যের বেশি সঠিক পরিমাণ লিখুন।" };
    }
    overrideAmountMinor = amt;
  }

  try {
    const res = await processRecurringOccurrence({
      ruleId: parsed.data.ruleId,
      dueDate: parsed.data.dueDate,
      action: parsed.data.action,
      overrideAmountMinor,
    });

    if (!res.ok) {
      if (res.reason === "ALREADY_PROCESSED") {
        return { status: "error", message: BN.recurring.alreadyProcessed };
      }
      return { status: "error", message: BN.auth.genericError };
    }

    revalidatePath("/recurring");
    revalidatePath("/transactions");
    revalidatePath("/accounts");
    revalidatePath("/dashboard");
    return {
      status: "success",
      message:
        parsed.data.action === "confirm"
          ? BN.recurring.confirmedSuccess
          : BN.recurring.skippedSuccess,
    };
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }
}

export async function toggleRecurringActiveAction(
  ruleId: string,
  isActive: boolean,
): Promise<ActionResult> {
  const id = z.string().uuid().safeParse(ruleId);
  if (!id.success) return { status: "error", message: BN.auth.genericError };

  await toggleRecurringRuleActive(id.data, isActive);
  revalidatePath("/recurring");
  revalidatePath("/dashboard");
  return { status: "success" };
}
