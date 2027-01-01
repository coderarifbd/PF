"use server";

import { z } from "zod";
import { requireActiveUser } from "@/dal/context";
import { removePushSubscriptions, savePushSubscription } from "@/dal/push";
import { getPushPublicKey, isAllowedPushEndpoint } from "@/lib/push";

const base64Url = /^[A-Za-z0-9_-]+=*$/;

const subscriptionSchema = z.object({
  endpoint: z.string().max(1000).refine(isAllowedPushEndpoint),
  p256dh: z.string().max(200).regex(base64Url),
  auth: z.string().max(100).regex(base64Url),
});

export async function savePushSubscriptionAction(input: {
  endpoint: string;
  p256dh: string;
  auth: string;
}): Promise<{ ok: boolean }> {
  const parsed = subscriptionSchema.safeParse(input);
  if (!parsed.success || !getPushPublicKey()) return { ok: false };
  try {
    await savePushSubscription(parsed.data, await requireActiveUser());
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

export async function removePushSubscriptionAction(
  endpoint: string,
): Promise<{ ok: boolean }> {
  const parsed = z.string().min(1).max(1000).safeParse(endpoint);
  if (!parsed.success) return { ok: false };
  try {
    await removePushSubscriptions(parsed.data, await requireActiveUser());
    return { ok: true };
  } catch {
    return { ok: false };
  }
}
