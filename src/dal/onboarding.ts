import { eq } from "drizzle-orm";
import { accounts, auditLog, settings } from "@/db/schema";
import type { CurrencyCode, DigitStyle } from "@/domain/format";
import type { AccountType } from "@/domain/money";
import { getDhakaDateString } from "@/domain/timezone";
import { withUserDb, type AuthenticatedUser } from "./context";
import { seedDefaultCategoriesInTx } from "./categories";

export interface OnboardingAccountInput {
  name: string;
  type: AccountType;
  currency: CurrencyCode;
  openingBalanceMinor: number;
}

export async function completeOnboarding(
  input: {
    mainCurrency: CurrencyCode;
    defaultUsdRateMicros: number;
    digitStyle: DigitStyle;
    initialAccounts: OnboardingAccountInput[];
  },
  user?: AuthenticatedUser,
): Promise<void> {
  await withUserDb(async (tx, userId) => {
    await tx
      .insert(settings)
      .values({
        userId,
        mainCurrency: input.mainCurrency,
        defaultUsdRateMicros: input.defaultUsdRateMicros,
        digitStyle: input.digitStyle,
        onboardingCompleted: true,
      })
      .onConflictDoUpdate({
        target: settings.userId,
        set: {
          mainCurrency: input.mainCurrency,
          defaultUsdRateMicros: input.defaultUsdRateMicros,
          digitStyle: input.digitStyle,
          onboardingCompleted: true,
          updatedAt: new Date(),
        },
      });

    await seedDefaultCategoriesInTx(tx, userId);

    const today = getDhakaDateString();
    let sortOrder = 0;

    for (const acc of input.initialAccounts) {
      const trimmed = acc.name.trim();
      if (!trimmed) continue;
      sortOrder += 10;

      const [created] = await tx
        .insert(accounts)
        .values({
          userId,
          name: trimmed,
          type: acc.type,
          currency: acc.currency,
          openingBalanceMinor: acc.openingBalanceMinor,
          openingDate: today,
          sortOrder,
        })
        .returning();

      if (created) {
        await tx.insert(auditLog).values({
          userId,
          entityType: "account",
          entityId: created.id,
          action: "create",
          beforeJson: null,
          afterJson: created,
        });
      }
    }
  }, user);
}

export async function skipOnboarding(user?: AuthenticatedUser): Promise<void> {
  await withUserDb(async (tx, userId) => {
    await tx
      .insert(settings)
      .values({
        userId,
        onboardingCompleted: true,
      })
      .onConflictDoUpdate({
        target: settings.userId,
        set: {
          onboardingCompleted: true,
          updatedAt: new Date(),
        },
      });

    await seedDefaultCategoriesInTx(tx, userId);

    // Touch settings row to guarantee existence
    await tx
      .select({ id: settings.userId })
      .from(settings)
      .where(eq(settings.userId, userId))
      .limit(1);
  }, user);
}
