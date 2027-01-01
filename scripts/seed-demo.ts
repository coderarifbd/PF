import { config } from "dotenv";
import { eq } from "drizzle-orm";
import { getAuth } from "../src/lib/auth";
import { getDb } from "../src/db";
import { users } from "../src/db/schema";
import { completeOnboarding } from "../src/dal/onboarding";
import { createSingleTransaction } from "../src/dal/transactions";
import { listAccountsWithBalances } from "../src/dal/accounts";
import { listCategoriesWithUsage } from "../src/dal/categories";
import { getDhakaDateString } from "../src/domain/timezone";
import type { AuthenticatedUser } from "../src/dal/context";

config({ path: ".env.local" });
config({ path: ".env" });

/**
 * Local-development demo seed script.
 * Hard-guarded: REFUSES to run in production or on Vercel.
 *
 * Usage: pnpm exec tsx scripts/seed-demo.ts
 */
async function main() {
  if (
    process.env.NODE_ENV === "production" ||
    process.env.VERCEL === "1" ||
    process.env.VERCEL_ENV === "production"
  ) {
    console.error("ABORTED: seed-demo.ts cannot run in production.");
    process.exit(1);
  }

  const demoEmail = "demo@amarhisab.local";
  const demoPassword = "DemoPassword123!";
  const db = getDb();

  let existing = (
    await db.select().from(users).where(eq(users.email, demoEmail)).limit(1)
  )[0];

  if (!existing) {
    await getAuth().api.signUpEmail({
      body: {
        name: "ডেমো ব্যবহারকারী",
        email: demoEmail,
        password: demoPassword,
      },
    });
    await db
      .update(users)
      .set({ emailVerified: true })
      .where(eq(users.email, demoEmail));

    existing = (
      await db.select().from(users).where(eq(users.email, demoEmail)).limit(1)
    )[0];
  }

  if (!existing) {
    throw new Error("Failed to create demo user.");
  }

  const demoUser: AuthenticatedUser = {
    id: existing.id,
    name: existing.name,
    email: existing.email,
    emailVerified: true,
    role: "user",
    status: "active",
    deletedAt: null,
  };

  await completeOnboarding(
    {
      mainCurrency: "BDT",
      defaultUsdRateMicros: 121_000_000,
      digitStyle: "bn",
      initialAccounts: [
        {
          name: "হাতের নগদ",
          type: "cash",
          currency: "BDT",
          openingBalanceMinor: 1_500_000,
        },
        {
          name: "বিকাশ",
          type: "bkash",
          currency: "BDT",
          openingBalanceMinor: 850_000,
        },
        {
          name: "পেওনিয়ার (USD)",
          type: "payoneer",
          currency: "USD",
          openingBalanceMinor: 45_000,
        },
      ],
    },
    demoUser,
  );

  const accs = await listAccountsWithBalances(demoUser);
  const cats = await listCategoriesWithUsage(demoUser);
  const cashAcc = accs.find((a) => a.type === "cash");
  const foodCat = cats.find((c) => c.name === "বাজার ও খাবার");
  const salaryCat = cats.find((c) => c.name === "বেতন");

  if (cashAcc) {
    const today = getDhakaDateString();
    await createSingleTransaction(
      {
        type: "income",
        accountId: cashAcc.id,
        categoryId: salaryCat?.id ?? null,
        amountMinor: 4_500_000,
        dhakaDate: today,
        note: "মাসিক বেতন (ডেমো)",
      },
      demoUser,
    );
    await createSingleTransaction(
      {
        type: "expense",
        accountId: cashAcc.id,
        categoryId: foodCat?.id ?? null,
        amountMinor: 125_000,
        dhakaDate: today,
        note: "সাপ্তাহিক কাঁচাবাজার (ডেমো)",
      },
      demoUser,
    );
  }

  console.info(
    `Demo user ready (local dev only): ${demoEmail} / ${demoPassword}`,
  );
  process.exit(0);
}

main().catch((err) => {
  console.error("Demo seed failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
