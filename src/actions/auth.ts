"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getAuth } from "@/lib/auth";
import { getDb } from "@/db";
import { appConfig, users } from "@/db/schema/auth";
import { AUTH_RATE_LIMITS, consumeRateLimit } from "@/lib/rate-limit";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { BN } from "@/i18n/bn";

export interface AuthActionState {
  status: "idle" | "success" | "error";
  message?: string;
}

const signUpSchema = z
  .object({
    name: z.string().trim().min(2, BN.validation.nameRequired).max(100),
    email: z.string().trim().email(BN.validation.emailInvalid).toLowerCase(),
    password: z.string().min(8, BN.validation.passwordMin).max(128),
    confirmPassword: z.string(),
    turnstileToken: z.string().optional(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: BN.validation.passwordMismatch,
    path: ["confirmPassword"],
  });

const loginSchema = z.object({
  email: z.string().trim().email(BN.validation.emailInvalid).toLowerCase(),
  password: z.string().min(1, BN.validation.passwordMin).max(128),
  turnstileToken: z.string().optional(),
});

const emailOnlySchema = z.object({
  email: z.string().trim().email(BN.validation.emailInvalid).toLowerCase(),
  turnstileToken: z.string().optional(),
});

const resetPasswordSchema = z
  .object({
    token: z.string().min(1, BN.validation.tokenMissing),
    password: z.string().min(8, BN.validation.passwordMin).max(128),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: BN.validation.passwordMismatch,
    path: ["confirmPassword"],
  });

async function getClientIp(): Promise<string> {
  const hdrs = await headers();
  const forwarded = hdrs.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "unknown";
  }
  return hdrs.get("x-real-ip") ?? "unknown";
}

async function isRegistrationEnabled(): Promise<boolean> {
  try {
    const rows = await getDb()
      .select()
      .from(appConfig)
      .where(eq(appConfig.key, "registration_enabled"))
      .limit(1);
    if (!rows[0]) return true;
    return rows[0].value !== false;
  } catch {
    return true;
  }
}

export async function signUpAction(
  _prev: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = signUpSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
    turnstileToken: formData.get("cf-turnstile-response") ?? undefined,
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? BN.auth.genericError,
    };
  }

  const ip = await getClientIp();
  const turnstile = await verifyTurnstileToken(parsed.data.turnstileToken, ip);
  if (!turnstile.ok) {
    return { status: "error", message: BN.auth.botCheckFailed };
  }

  const ipLimit = await consumeRateLimit(AUTH_RATE_LIMITS.signup, `ip:${ip}`);
  const emailLimit = await consumeRateLimit(
    AUTH_RATE_LIMITS.signup,
    `email:${parsed.data.email}`,
  );
  if (!ipLimit.allowed || !emailLimit.allowed) {
    return { status: "error", message: BN.auth.rateLimited };
  }

  const allowed = await isRegistrationEnabled();
  if (!allowed) {
    return { status: "error", message: BN.auth.registrationClosed };
  }

  try {
    await getAuth().api.signUpEmail({
      body: {
        name: parsed.data.name,
        email: parsed.data.email,
        password: parsed.data.password,
        callbackURL: "/verify-email?verified=1",
      },
      headers: await headers(),
    });
  } catch (err) {
    if (process.env.NODE_ENV !== "production") {
      console.warn(
        "[DEV AUTH] signUpEmail did not create a new user:",
        err instanceof Error ? err.message : "unknown_error",
      );
    }
    // Intentionally swallow "already exists" errors so we NEVER enumerate emails.
  }

  return {
    status: "success",
    message: BN.auth.signupGenericSuccess,
  };
}

export async function loginAction(
  _prev: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    turnstileToken: formData.get("cf-turnstile-response") ?? undefined,
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? BN.auth.loginGenericError,
    };
  }

  const ip = await getClientIp();
  const turnstile = await verifyTurnstileToken(parsed.data.turnstileToken, ip);
  if (!turnstile.ok) {
    return { status: "error", message: BN.auth.botCheckFailed };
  }

  const ipLimit = await consumeRateLimit(AUTH_RATE_LIMITS.login, `ip:${ip}`);
  const emailLimit = await consumeRateLimit(
    AUTH_RATE_LIMITS.login,
    `email:${parsed.data.email}`,
  );
  if (!ipLimit.allowed || !emailLimit.allowed) {
    return { status: "error", message: BN.auth.rateLimited };
  }

  let isDeletionPending = false;
  try {
    const result = await getAuth().api.signInEmail({
      body: {
        email: parsed.data.email,
        password: parsed.data.password,
      },
      headers: await headers(),
    });

    if (!result?.user) {
      return { status: "error", message: BN.auth.loginGenericError };
    }

    const dbUser = await getDb()
      .select({
        id: users.id,
        status: users.status,
        deletedAt: users.deletedAt,
      })
      .from(users)
      .where(eq(users.id, result.user.id))
      .limit(1);

    if (dbUser[0]?.status === "suspended") {
      await getAuth().api.signOut({ headers: await headers() });
      return { status: "error", message: BN.auth.suspendedError };
    }
    isDeletionPending = Boolean(dbUser[0]?.deletedAt);

    await getDb()
      .update(users)
      .set({ lastLoginAt: new Date(), updatedAt: new Date() })
      .where(eq(users.id, result.user.id));
  } catch {
    return { status: "error", message: BN.auth.loginGenericError };
  }

  redirect(isDeletionPending ? "/cancel-deletion" : "/dashboard");
}

export async function resendVerificationAction(
  _prev: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = emailOnlySchema.safeParse({
    email: formData.get("email"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? BN.validation.emailInvalid,
    };
  }

  const emailLimit = await consumeRateLimit(
    AUTH_RATE_LIMITS.resendVerification,
    `email:${parsed.data.email}`,
  );
  if (!emailLimit.allowed) {
    return { status: "error", message: BN.auth.rateLimited };
  }

  try {
    await getAuth().api.sendVerificationEmail({
      body: {
        email: parsed.data.email,
        callbackURL: "/verify-email?verified=1",
      },
      headers: await headers(),
    });
  } catch {
    // Never reveal whether the email exists or is already verified.
  }

  return {
    status: "success",
    message: BN.auth.resendGenericSuccess,
  };
}

export async function forgotPasswordAction(
  _prev: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = emailOnlySchema.safeParse({
    email: formData.get("email"),
    turnstileToken: formData.get("cf-turnstile-response") ?? undefined,
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? BN.validation.emailInvalid,
    };
  }

  const ip = await getClientIp();
  const turnstile = await verifyTurnstileToken(parsed.data.turnstileToken, ip);
  if (!turnstile.ok) {
    return { status: "error", message: BN.auth.botCheckFailed };
  }

  const ipLimit = await consumeRateLimit(
    AUTH_RATE_LIMITS.forgotPassword,
    `ip:${ip}`,
  );
  const emailLimit = await consumeRateLimit(
    AUTH_RATE_LIMITS.forgotPassword,
    `email:${parsed.data.email}`,
  );
  if (!ipLimit.allowed || !emailLimit.allowed) {
    return { status: "error", message: BN.auth.rateLimited };
  }

  try {
    await getAuth().api.requestPasswordReset({
      body: {
        email: parsed.data.email,
        redirectTo: "/reset-password",
      },
      headers: await headers(),
    });
  } catch {
    // Never reveal whether the email is registered.
  }

  return {
    status: "success",
    message: BN.auth.forgotGenericSuccess,
  };
}

export async function resetPasswordAction(
  _prev: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = resetPasswordSchema.safeParse({
    token: formData.get("token"),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? BN.auth.genericError,
    };
  }

  try {
    await getAuth().api.resetPassword({
      body: {
        token: parsed.data.token,
        newPassword: parsed.data.password,
      },
      headers: await headers(),
    });

    return {
      status: "success",
      message: BN.auth.resetSuccess,
    };
  } catch {
    return {
      status: "error",
      message: BN.auth.resetInvalidOrExpired,
    };
  }
}

export async function logoutAction(): Promise<void> {
  try {
    await getAuth().api.signOut({
      headers: await headers(),
    });
  } catch {
    // Ignore if already signed out
  }
  redirect("/login");
}
