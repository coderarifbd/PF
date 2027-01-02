"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import {
  cancelAccountDeletion,
  getDeletionCheck,
  scheduleAccountDeletion,
} from "@/dal/account-deletion";
import { getServerUser, requireActiveUser } from "@/dal/context";
import { removePushSubscriptions } from "@/dal/push";
import {
  setHideAmountsPreference,
  updateUserPreferences,
} from "@/dal/settings";
import { getDb } from "@/db";
import { sessions, users } from "@/db/schema/auth";
import { getAuth } from "@/lib/auth";
import { AUTH_RATE_LIMITS, consumeRateLimit } from "@/lib/rate-limit";
import { parseExchangeRateToMicros } from "@/domain/money";
import { BN } from "@/i18n/bn";
import type { ActionResult } from "./accounts";

const preferencesSchema = z.object({
  mainCurrency: z.enum(["BDT", "USD"]),
  usdRateRaw: z.string().min(1),
  digitStyle: z.enum(["bn", "en"]),
  monthStartDay: z.coerce.number().int().min(1).max(28),
  theme: z.enum(["light", "dark", "system"]),
});

const profileSchema = z.object({
  name: z.string().trim().min(2, BN.validation.nameRequired).max(100),
});

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "বর্তমান পাসওয়ার্ড দিন।"),
    newPassword: z.string().min(8, BN.validation.passwordMin).max(128),
    confirmPassword: z.string(),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: BN.validation.passwordMismatch,
    path: ["confirmPassword"],
  });

const deleteAccountSchema = z.object({
  confirmPhrase: z.string().trim(),
  currentPassword: z.string().max(128).optional(),
});

export async function toggleHideAmountsAction(
  nextHidden: boolean,
): Promise<{ ok: boolean; hideAmounts: boolean }> {
  const parsed = z.boolean().safeParse(nextHidden);
  if (!parsed.success) {
    return { ok: false, hideAmounts: false };
  }

  try {
    const saved = await setHideAmountsPreference(parsed.data);
    revalidatePath("/dashboard");
    return { ok: true, hideAmounts: saved };
  } catch {
    return { ok: false, hideAmounts: !parsed.data };
  }
}

export async function updatePreferencesAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = preferencesSchema.safeParse({
    mainCurrency: formData.get("mainCurrency") || "BDT",
    usdRateRaw: formData.get("usdRate") || "120",
    digitStyle: formData.get("digitStyle") || "bn",
    monthStartDay: formData.get("monthStartDay") || "1",
    theme: formData.get("theme") || "system",
  });

  if (!parsed.success) {
    return { status: "error", message: BN.auth.genericError };
  }

  const rateMicros = parseExchangeRateToMicros(parsed.data.usdRateRaw);
  if (!rateMicros) {
    return { status: "error", message: "সঠিক ডলার রেট লিখুন।" };
  }

  try {
    await updateUserPreferences({
      mainCurrency: parsed.data.mainCurrency,
      defaultUsdRateMicros: rateMicros,
      digitStyle: parsed.data.digitStyle,
      monthStartDay: parsed.data.monthStartDay,
      theme: parsed.data.theme,
    });
    revalidatePath("/settings");
    revalidatePath("/dashboard");
    revalidatePath("/accounts");
    revalidatePath("/reports");
    return { status: "success", message: "সেটিংস সংরক্ষিত হয়েছে।" };
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }
}

export async function updateProfileAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = profileSchema.safeParse({
    name: formData.get("name"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? BN.auth.genericError,
    };
  }

  try {
    const user = await requireActiveUser();
    await getDb()
      .update(users)
      .set({ name: parsed.data.name, updatedAt: new Date() })
      .where(eq(users.id, user.id));

    revalidatePath("/settings");
    revalidatePath("/dashboard");
    return { status: "success", message: "প্রোফাইল আপডেট হয়েছে।" };
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }
}

export async function changePasswordAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = changePasswordSchema.safeParse({
    currentPassword: formData.get("currentPassword"),
    newPassword: formData.get("newPassword"),
    confirmPassword: formData.get("confirmPassword"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? BN.auth.genericError,
    };
  }

  try {
    await requireActiveUser();
    await getAuth().api.changePassword({
      body: {
        currentPassword: parsed.data.currentPassword,
        newPassword: parsed.data.newPassword,
        revokeOtherSessions: true,
      },
      headers: await headers(),
    });
    return {
      status: "success",
      message:
        "পাসওয়ার্ড পরিবর্তন হয়েছে এবং অন্যান্য ডিভাইস থেকে লগআউট করা হয়েছে।",
    };
  } catch {
    return {
      status: "error",
      message: "বর্তমান পাসওয়ার্ড সঠিক নয় বা পরিবর্তন করা যায়নি।",
    };
  }
}

export async function listMySessions() {
  const user = await requireActiveUser();
  return getDb()
    .select({
      id: sessions.id,
      ipAddress: sessions.ipAddress,
      userAgent: sessions.userAgent,
      createdAt: sessions.createdAt,
      expiresAt: sessions.expiresAt,
    })
    .from(sessions)
    .where(eq(sessions.userId, user.id))
    .orderBy(desc(sessions.createdAt))
    .limit(20);
}

export async function revokeSessionAction(
  sessionId: string,
): Promise<ActionResult> {
  const id = z.string().uuid().safeParse(sessionId);
  if (!id.success) return { status: "error", message: BN.auth.genericError };

  try {
    const user = await requireActiveUser();
    await getDb()
      .delete(sessions)
      .where(and(eq(sessions.id, id.data), eq(sessions.userId, user.id)));
    revalidatePath("/settings");
    return { status: "success", message: "সেশন বন্ধ করা হয়েছে।" };
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }
}

export async function signOutAllDevicesAction(): Promise<void> {
  const user = await requireActiveUser();
  await getDb().delete(sessions).where(eq(sessions.userId, user.id));
  try {
    // Signed-out devices must stop receiving reminders too.
    await removePushSubscriptions(undefined, user);
  } catch {
    // Signing out matters more
  }
  try {
    await getAuth().api.signOut({ headers: await headers() });
  } catch {
    // Ignore cookie cleanup error
  }
  redirect("/login");
}

/**
 * Schedules account deletion with a 7-day grace period and signs out all
 * devices. Needs the password, or a fresh Google login if there is none.
 */
export async function scheduleAccountDeletionAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = deleteAccountSchema.safeParse({
    confirmPhrase: formData.get("confirmPhrase"),
    currentPassword: formData.get("currentPassword") || undefined,
  });

  if (!parsed.success || parsed.data.confirmPhrase !== "DELETE") {
    return { status: "error", message: BN.accountDeletion.wrongPhrase };
  }

  try {
    const user = await requireActiveUser();
    const requestHeaders = await headers();
    const session = await getAuth().api.getSession({ headers: requestHeaders });
    const check = await getDeletionCheck(
      user.id,
      session?.session.createdAt ?? new Date(0),
    );

    if (check === "google") {
      return { status: "error", message: BN.accountDeletion.googleExpired };
    }
    if (check === "password") {
      const limit = await consumeRateLimit(
        AUTH_RATE_LIMITS.confirmDeletion,
        `user:${user.id}`,
      );
      if (!limit.allowed) {
        return { status: "error", message: BN.auth.rateLimited };
      }
      try {
        await getAuth().api.verifyPassword({
          body: { password: parsed.data.currentPassword ?? "" },
          headers: requestHeaders,
        });
      } catch {
        return { status: "error", message: BN.accountDeletion.wrongPassword };
      }
    }

    await scheduleAccountDeletion(user.id);
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }

  try {
    await getAuth().api.signOut({ headers: await headers() });
  } catch {
    // Ignore cookie cleanup error
  }
  redirect("/login?deletion=requested");
}

/** Keeps an account that is waiting to be deleted. Signing in is the proof. */
export async function cancelAccountDeletionAction(): Promise<ActionResult> {
  try {
    const user = await getServerUser();
    if (
      !user?.emailVerified ||
      user.status !== "active" ||
      !(await cancelAccountDeletion(user.id))
    ) {
      return { status: "error", message: BN.auth.genericError };
    }
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }
  redirect("/dashboard");
}
