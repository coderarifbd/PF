"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  copyBudgetsFromLastMonth,
  deleteBudget,
  upsertBudget,
} from "@/dal/budgets";
import { parseMoneyInputToMinor } from "@/domain/format";
import { BN } from "@/i18n/bn";
import type { ActionResult } from "./accounts";

const upsertBudgetSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/, "সঠিক মাস নির্বাচন করুন।"),
  categoryId: z.string().uuid().optional().or(z.literal("")),
  limitRaw: z.string().min(1, "বাজেটের পরিমাণ লিখুন।"),
});

export async function upsertBudgetAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = upsertBudgetSchema.safeParse({
    month: formData.get("month"),
    categoryId: formData.get("categoryId") || "",
    limitRaw: formData.get("limit"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? BN.auth.genericError,
    };
  }

  const limitMinor = parseMoneyInputToMinor(parsed.data.limitRaw);
  if (limitMinor === null || limitMinor <= 0) {
    return { status: "error", message: "শূন্যের বেশি সঠিক পরিমাণ লিখুন।" };
  }

  try {
    const res = await upsertBudget({
      month: parsed.data.month,
      categoryId: parsed.data.categoryId || null,
      limitMinor,
    });
    if (!res.ok) {
      return { status: "error", message: BN.auth.genericError };
    }
    revalidatePath("/budgets");
    revalidatePath("/dashboard");
    return { status: "success", message: BN.budgets.savedSuccess };
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }
}

export async function deleteBudgetAction(
  budgetId: string,
): Promise<ActionResult> {
  const id = z.string().uuid().safeParse(budgetId);
  if (!id.success) {
    return { status: "error", message: BN.auth.genericError };
  }

  try {
    await deleteBudget(id.data);
    revalidatePath("/budgets");
    revalidatePath("/dashboard");
    return { status: "success", message: BN.budgets.deletedSuccess };
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }
}

export async function copyBudgetsAction(month: string): Promise<ActionResult> {
  const parsed = z.string().regex(/^\d{4}-\d{2}$/).safeParse(month);
  if (!parsed.success) {
    return { status: "error", message: BN.auth.genericError };
  }

  try {
    const res = await copyBudgetsFromLastMonth(parsed.data);
    revalidatePath("/budgets");
    revalidatePath("/dashboard");
    if (res.copiedCount === 0) {
      return { status: "error", message: BN.budgets.nothingToCopy };
    }
    return { status: "success", message: BN.budgets.copiedSuccess };
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }
}
