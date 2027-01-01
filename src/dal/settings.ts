import { cache } from "react";
import { eq } from "drizzle-orm";
import { settings } from "@/db/schema";
import { withUserDb, type AuthenticatedUser } from "./context";

export type UserSettings = typeof settings.$inferSelect;

const getOrCreateUserSettingsCached = cache(
  async (userId: string): Promise<UserSettings> => {
    return withUserDb(
      async (tx, uid) => {
        const existing = await tx
          .select()
          .from(settings)
          .where(eq(settings.userId, uid))
          .limit(1);

        if (existing[0]) {
          return existing[0];
        }

        const inserted = await tx
          .insert(settings)
          .values({ userId: uid })
          .onConflictDoNothing()
          .returning();

        if (inserted[0]) {
          return inserted[0];
        }

        const fallback = await tx
          .select()
          .from(settings)
          .where(eq(settings.userId, uid))
          .limit(1);

        if (!fallback[0]) {
          throw new Error("Failed to initialize user settings.");
        }
        return fallback[0];
      },
      {
        id: userId,
        name: "",
        email: "",
        emailVerified: true,
        role: "user",
        status: "active",
        deletedAt: null,
      },
    );
  },
);

/**
 * Fetches the authenticated user's settings, creating a default row on first access.
 * Deduplicated per-request via React `cache()`.
 */
export async function getOrCreateUserSettings(
  user?: AuthenticatedUser,
): Promise<UserSettings> {
  if (user) {
    return getOrCreateUserSettingsCached(user.id);
  }
  return withUserDb(async (_tx, userId) =>
    getOrCreateUserSettingsCached(userId),
  );
}

export async function setHideAmountsPreference(
  hideAmounts: boolean,
  user?: AuthenticatedUser,
): Promise<boolean> {
  return withUserDb(async (tx, userId) => {
    await tx
      .insert(settings)
      .values({ userId, hideAmounts })
      .onConflictDoUpdate({
        target: settings.userId,
        set: { hideAmounts, updatedAt: new Date() },
      });
    return hideAmounts;
  }, user);
}

export async function updateUserPreferences(
  input: {
    mainCurrency: "BDT" | "USD";
    defaultUsdRateMicros: number;
    digitStyle: "bn" | "en";
    monthStartDay: number;
    theme: "light" | "dark" | "system";
  },
  user?: AuthenticatedUser,
): Promise<UserSettings> {
  return withUserDb(async (tx, userId) => {
    const [updated] = await tx
      .insert(settings)
      .values({
        userId,
        mainCurrency: input.mainCurrency,
        defaultUsdRateMicros: input.defaultUsdRateMicros,
        digitStyle: input.digitStyle,
        monthStartDay: input.monthStartDay,
        theme: input.theme,
      })
      .onConflictDoUpdate({
        target: settings.userId,
        set: {
          mainCurrency: input.mainCurrency,
          defaultUsdRateMicros: input.defaultUsdRateMicros,
          digitStyle: input.digitStyle,
          monthStartDay: input.monthStartDay,
          theme: input.theme,
          updatedAt: new Date(),
        },
      })
      .returning();

    if (!updated) {
      throw new Error("Failed to update settings.");
    }
    return updated;
  }, user);
}
