"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  completeOnboarding,
  skipOnboarding,
  type OnboardingAccountInput,
} from "@/dal/onboarding";
import { parseMoneyInputToMinor } from "@/domain/format";
import { parseExchangeRateToMicros } from "@/domain/money";
import { BN } from "@/i18n/bn";
import type { ActionResult } from "./accounts";

const onboardingSchema = z.object({
  mainCurrency: z.enum(["BDT", "USD"]),
  usdRateRaw: z.string().min(1),
  digitStyle: z.enum(["bn", "en"]),
  accountsJson: z.string().default("[]"),
});

const accountItemSchema = z.object({
  name: z.string().trim().max(80),
  type: z.enum([
    "cash",
    "bank",
    "bkash",
    "nagad",
    "rocket",
    "payoneer",
    "binance",
    "savings",
    "credit_card",
  ]),
  currency: z.enum(["BDT", "USD"]),
  openingBalanceRaw: z.string().default("0"),
});

export async function completeOnboardingAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = onboardingSchema.safeParse({
    mainCurrency: formData.get("mainCurrency") || "BDT",
    usdRateRaw: formData.get("usdRate") || "120",
    digitStyle: formData.get("digitStyle") || "bn",
    accountsJson: formData.get("accountsJson") || "[]",
  });

  if (!parsed.success) {
    return { status: "error", message: BN.auth.genericError };
  }

  const rateMicros = parseExchangeRateToMicros(parsed.data.usdRateRaw);
  if (!rateMicros) {
    return { status: "error", message: "সঠিক ডলার রেট লিখুন (যেমন: ১২০)।" };
  }

  const initialAccounts: OnboardingAccountInput[] = [];
  try {
    const rawList = JSON.parse(parsed.data.accountsJson) as unknown;
    const validatedList = z.array(accountItemSchema).max(20).parse(rawList);
    for (const item of validatedList) {
      if (!item.name) continue;
      const minor = parseMoneyInputToMinor(item.openingBalanceRaw || "0");
      if (minor === null) {
        return {
          status: "error",
          message: `"${item.name}" অ্যাকাউন্টের ব্যালেন্স সঠিক নয়।`,
        };
      }
      initialAccounts.push({
        name: item.name,
        type: item.type,
        currency: item.currency,
        openingBalanceMinor:
          item.type === "credit_card" ? -Math.abs(minor) : minor,
      });
    }
  } catch {
    return { status: "error", message: "অ্যাকাউন্টের তথ্য সঠিক নয়।" };
  }

  try {
    await completeOnboarding({
      mainCurrency: parsed.data.mainCurrency,
      defaultUsdRateMicros: rateMicros,
      digitStyle: parsed.data.digitStyle,
      initialAccounts,
    });
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }

  revalidatePath("/dashboard");
  revalidatePath("/accounts");
  revalidatePath("/categories");
  redirect("/dashboard");
}

export async function skipOnboardingAction(): Promise<void> {
  await skipOnboarding();
  revalidatePath("/dashboard");
  revalidatePath("/categories");
  redirect("/dashboard");
}
