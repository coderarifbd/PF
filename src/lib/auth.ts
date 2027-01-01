import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  authAccounts,
  sessions,
  users,
  verificationTokens,
} from "@/db/schema/auth";
import {
  buildPasswordResetEmail,
  buildVerificationEmail,
  sendTransactionalEmail,
} from "@/lib/email";
import { USER_LIMITS } from "@/domain/limits";

const googleClientId = process.env.GOOGLE_CLIENT_ID;
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET;

function createAuth() {
  return betterAuth({
    appName: "আমার হিসাব",
    baseURL:
      process.env.BETTER_AUTH_URL ??
      process.env.NEXT_PUBLIC_APP_URL ??
      "http://localhost:3000",
    trustedOrigins:
      process.env.NODE_ENV !== "production"
        ? ["http://localhost:3000", "http://localhost:3001"]
        : undefined,
    secret:
      process.env.BETTER_AUTH_SECRET ??
      (process.env.NODE_ENV !== "production"
        ? "dev-only-insecure-secret-replace-in-production-32chars"
        : undefined),
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      schema: {
        user: users,
        session: sessions,
        account: authAccounts,
        verification: verificationTokens,
      },
    }),
    advanced: {
      database: {
        generateId: "uuid",
      },
      cookiePrefix: "amar_hisab",
    },
    session: {
      expiresIn: 60 * 60 * 24 * 30, // 30 days
      updateAge: 60 * 60 * 24, // refresh every 24h
      cookieCache: {
        enabled: false, // Always check DB session so revocation is immediate
      },
    },
    user: {
      additionalFields: {
        role: {
          type: "string",
          required: false,
          defaultValue: "user",
          input: false, // NEVER writable via signup or profile API
        },
        status: {
          type: "string",
          required: false,
          defaultValue: "active",
          input: false,
        },
        deletedAt: {
          type: "date",
          required: false,
          input: false,
        },
        purgeAfter: {
          type: "date",
          required: false,
          input: false,
        },
        lastLoginAt: {
          type: "date",
          required: false,
          input: false,
        },
      },
    },
    account: {
      // Prevent Google OAuth from automatically linking to an existing unverified
      // email/password account (Section 7.1 security rule).
      accountLinking: {
        enabled: false,
      },
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      resetPasswordTokenExpiresIn: USER_LIMITS.passwordResetExpirySeconds,
      revokeSessionsOnPasswordReset: true,
      async sendResetPassword({ user, url }) {
        const email = buildPasswordResetEmail({ name: user.name, url });
        await sendTransactionalEmail({
          to: user.email,
          ...email,
        });
      },
      async onPasswordReset({ user }) {
        // Defense in depth: guarantee all sessions across all devices are revoked
        await getDb().delete(sessions).where(eq(sessions.userId, user.id));
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: false,
      expiresIn: 60 * 60 * 24, // 24 hours
      async sendVerificationEmail({ user, url }) {
        const email = buildVerificationEmail({ name: user.name, url });
        await sendTransactionalEmail({
          to: user.email,
          ...email,
        });
      },
    },
    ...(googleClientId && googleClientSecret
      ? {
          socialProviders: {
            google: {
              clientId: googleClientId,
              clientSecret: googleClientSecret,
            },
          },
        }
      : {}),
    plugins: [nextCookies()],
  });
}

type AuthInstance = ReturnType<typeof createAuth>;

let cachedAuth: AuthInstance | undefined;

export function getAuth(): AuthInstance {
  if (!cachedAuth) {
    cachedAuth = createAuth();
  }
  return cachedAuth;
}

export type ServerAuthSession = AuthInstance["$Infer"]["Session"];
