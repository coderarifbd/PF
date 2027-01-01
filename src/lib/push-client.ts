import {
  removePushSubscriptionAction,
  savePushSubscriptionAction,
} from "@/actions/push";

/** Which user this browser's subscription belongs to, for shared devices. */
const OWNER_KEY = "pf-push-owner";

export function isPushSupported(): boolean {
  return (
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

async function currentSubscription(): Promise<PushSubscription | null> {
  if (!isPushSupported()) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
}

export async function isPushOn(userId: string): Promise<boolean> {
  return (
    window.localStorage.getItem(OWNER_KEY) === userId &&
    (await currentSubscription()) !== null
  );
}

export async function turnPushOn(
  userId: string,
  publicKey: string,
): Promise<"on" | "blocked" | "failed"> {
  if ((await Notification.requestPermission()) !== "granted") return "blocked";
  try {
    // A subscription left by another user of this device must not be reused.
    await (await currentSubscription())?.unsubscribe();
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: publicKey,
    });
    const { keys } = subscription.toJSON();
    const saved = await savePushSubscriptionAction({
      endpoint: subscription.endpoint,
      p256dh: keys?.p256dh ?? "",
      auth: keys?.auth ?? "",
    });
    if (!saved.ok) {
      await subscription.unsubscribe();
      return "failed";
    }
    window.localStorage.setItem(OWNER_KEY, userId);
    return "on";
  } catch {
    return "failed";
  }
}

export async function turnPushOff(): Promise<void> {
  try {
    const subscription = await currentSubscription();
    if (!subscription) return;
    // Unsubscribing in the browser is what stops notifications; the server
    // drops the row now, or later when delivery says the device is gone.
    await subscription.unsubscribe();
    await removePushSubscriptionAction(subscription.endpoint);
  } catch {
    // Nothing more can be done from here
  }
}
