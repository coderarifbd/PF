import { sendNotification, WebPushError } from "web-push";

/**
 * Web Push is free: browsers' own push services deliver it. It stays off until
 * both VAPID keys are set.
 */
export function getPushPublicKey(): string | null {
  return process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY
    ? process.env.VAPID_PUBLIC_KEY
    : null;
}

const PUSH_HOSTS = [
  "fcm.googleapis.com",
  "push.services.mozilla.com",
  "notify.windows.com",
  "push.apple.com",
];

/**
 * The browser tells us which URL to send to, so only known push services are
 * accepted. Otherwise this server could be made to call any address.
 */
export function isAllowedPushEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  return (
    url.protocol === "https:" &&
    url.port === "" &&
    PUSH_HOSTS.some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`))
  );
}

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** "gone" means the device unsubscribed and the row can be removed. */
export async function sendPush(
  target: PushTarget,
  message: { title: string; body: string; url: string },
): Promise<"sent" | "gone" | "failed"> {
  const publicKey = getPushPublicKey();
  if (!publicKey || !isAllowedPushEndpoint(target.endpoint)) return "failed";
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";

  try {
    await sendNotification(
      {
        endpoint: target.endpoint,
        keys: { p256dh: target.p256dh, auth: target.auth },
      },
      JSON.stringify(message),
      {
        vapidDetails: {
          subject: appUrl.startsWith("https://")
            ? appUrl
            : "https://localhost",
          publicKey,
          privateKey: process.env.VAPID_PRIVATE_KEY!,
        },
        // Pointless after the day is over
        TTL: 12 * 60 * 60,
        timeout: 10_000,
      },
    );
    return "sent";
  } catch (error) {
    if (
      error instanceof WebPushError &&
      (error.statusCode === 404 || error.statusCode === 410)
    ) {
      return "gone";
    }
    // The status only: the endpoint is private and must not reach the logs.
    console.error(
      "Reminder push failed:",
      error instanceof WebPushError ? error.statusCode : (error as Error).name,
    );
    return "failed";
  }
}
