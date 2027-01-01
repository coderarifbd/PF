"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  createSavingsGoal,
  deleteSavingsGoal,
  setGoalAllocation,
  updateSavingsGoal,
} from "@/dal/goals";
import { formatMoney, parseMoneyInputToMinor } from "@/domain/format";
import { BN } from "@/i18n/bn";
import type { ActionResult } from "./accounts";

const createGoalSchema = z.object({
  name: z.string().trim().min(1, "লক্ষ্যের নাম লিখুন।").max(80),
  accountId: z.string().uuid("সঞ্চয় অ্যাকাউন্ট নির্বাচন করুন।"),
  targetRaw: z.string().min(1, "লক্ষ্যমাত্রা লিখুন।"),
  targetDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .or(z.literal("")),
});

const allocateSchema = z.object({
  goalId: z.string().uuid(),
  allocatedRaw: z.string().min(1, "পরিমাণ লিখুন।"),
});

export async function createSavingsGoalAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = createGoalSchema.safeParse({
    name: formData.get("name"),
    accountId: formData.get("accountId"),
    targetRaw: formData.get("target"),
    targetDate: formData.get("targetDate") || "",
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? BN.auth.genericError,
    };
  }

  const targetMinor = parseMoneyInputToMinor(parsed.data.targetRaw);
  if (targetMinor === null || targetMinor <= 0) {
    return { status: "error", message: "শূন্যের বেশি সঠিক পরিমাণ লিখুন।" };
  }

  try {
    const res = await createSavingsGoal({
      name: parsed.data.name,
      accountId: parsed.data.accountId,
      targetMinor,
      targetDate: parsed.data.targetDate || null,
    });
    if (!res.ok) {
      return { status: "error", message: BN.accounts.notFound };
    }
    revalidatePath("/goals");
    return { status: "success", message: BN.goals.savedGoal };
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }
}

export async function updateGoalAllocationAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = allocateSchema.safeParse({
    goalId: formData.get("goalId"),
    allocatedRaw: formData.get("allocated"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? BN.auth.genericError,
    };
  }

  const allocatedMinor = parseMoneyInputToMinor(parsed.data.allocatedRaw);
  if (allocatedMinor === null || allocatedMinor < 0) {
    return { status: "error", message: "সঠিক পরিমাণ লিখুন।" };
  }

  try {
    const res = await setGoalAllocation({
      goalId: parsed.data.goalId,
      allocatedMinor,
    });

    if (!res.ok) {
      if (res.reason === "EXCEEDS_ACCOUNT_BALANCE") {
        const avail = formatMoney(res.availableMinor ?? 0, {
          currency: res.currency ?? "BDT",
          digitStyle: "bn",
        });
        return { status: "error", message: BN.goals.exceedsBalance(avail) };
      }
      return { status: "error", message: BN.auth.genericError };
    }

    revalidatePath("/goals");
    return { status: "success", message: BN.goals.updatedAllocation };
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }
}

export async function updateSavingsGoalAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = createGoalSchema
    .extend({ goalId: z.string().uuid() })
    .safeParse({
      goalId: formData.get("goalId"),
      name: formData.get("name"),
      accountId: formData.get("accountId"),
      targetRaw: formData.get("target"),
      targetDate: formData.get("targetDate") || "",
    });
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? BN.auth.genericError,
    };
  }

  const targetMinor = parseMoneyInputToMinor(parsed.data.targetRaw);
  if (targetMinor === null || targetMinor <= 0) {
    return { status: "error", message: "শূন্যের বেশি সঠিক পরিমাণ লিখুন।" };
  }

  try {
    const res = await updateSavingsGoal({
      goalId: parsed.data.goalId,
      name: parsed.data.name,
      accountId: parsed.data.accountId,
      targetMinor,
      targetDate: parsed.data.targetDate || null,
    });
    if (!res.ok) {
      const messages = {
        NOT_FOUND: BN.auth.genericError,
        ACCOUNT_NOT_FOUND: BN.accounts.notFound,
        HAS_ALLOCATION: BN.goals.accountChangeBlocked,
      };
      return { status: "error", message: messages[res.reason] };
    }
    revalidatePath("/goals");
    return { status: "success", message: BN.goals.updatedGoal };
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }
}

export async function deleteSavingsGoalAction(
  goalId: string,
): Promise<ActionResult> {
  const id = z.string().uuid().safeParse(goalId);
  if (!id.success) return { status: "error", message: BN.auth.genericError };

  try {
    const res = await deleteSavingsGoal(id.data);
    if (!res.ok) return { status: "error", message: BN.auth.genericError };
    revalidatePath("/goals");
    return { status: "success" };
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }
}
