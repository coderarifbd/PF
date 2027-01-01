import { createECDH, randomBytes } from "crypto";
import { EventEmitter } from "events";
import https from "https";
import { Readable } from "stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateVAPIDKeys } from "web-push";
import { getPushPublicKey, sendPush } from "@/lib/push";

const ecdh = createECDH("prime256v1");
ecdh.generateKeys();
const device = {
  endpoint: "https://fcm.googleapis.com/fcm/send/test",
  p256dh: ecdh.getPublicKey().toString("base64url"),
  auth: randomBytes(16).toString("base64url"),
};
const message = { title: "t", body: "b", url: "/dashboard" };

/** Stands in for the browser's push service; nothing leaves this machine. */
function answerWith(statusCode: number) {
  return vi.spyOn(https, "request").mockImplementation(((
    _options: unknown,
    callback: (res: unknown) => void,
  ) => {
    const request = Object.assign(new EventEmitter(), {
      write: () => true,
      end: () =>
        callback(Object.assign(Readable.from(["x"]), { statusCode, headers: {} })),
    });
    return request;
  }) as unknown as typeof https.request);
}

describe("sendPush", () => {
  beforeEach(() => {
    const keys = generateVAPIDKeys();
    vi.stubEnv("VAPID_PUBLIC_KEY", keys.publicKey);
    vi.stubEnv("VAPID_PRIVATE_KEY", keys.privateKey);
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.test");
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("reports sent, gone and failed from the push service's answer", async () => {
    answerWith(201);
    expect(await sendPush(device, message)).toBe("sent");
    answerWith(410);
    expect(await sendPush(device, message)).toBe("gone");
    answerWith(500);
    expect(await sendPush(device, message)).toBe("failed");
  });

  it("never calls an unknown host and is off without keys", async () => {
    const request = answerWith(201);
    expect(
      await sendPush({ ...device, endpoint: "https://10.0.0.1/x" }, message),
    ).toBe("failed");
    vi.stubEnv("VAPID_PRIVATE_KEY", "");
    expect(getPushPublicKey()).toBeNull();
    expect(await sendPush(device, message)).toBe("failed");
    expect(request).not.toHaveBeenCalled();
  });
});
