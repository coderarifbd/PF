interface TurnstileVerifyResponse {
  success: boolean;
  "error-codes"?: string[];
}

/**
 * Verifies a Cloudflare Turnstile token on the server.
 * In local development/test without TURNSTILE_SECRET_KEY configured,
 * allows requests through so local development and automated tests work cleanly.
 * In production, TURNSTILE_SECRET_KEY is strictly required.
 */
export async function verifyTurnstileToken(
  token: string | null | undefined,
  remoteIp?: string | null,
): Promise<{ ok: boolean }> {
  const secretKey = process.env.TURNSTILE_SECRET_KEY;

  if (!secretKey) {
    if (process.env.NODE_ENV === "production") {
      return { ok: false };
    }
    return { ok: true };
  }

  if (!token || token.trim().length === 0) {
    return { ok: false };
  }

  try {
    const body = new URLSearchParams({
      secret: secretKey,
      response: token,
    });
    if (remoteIp) {
      body.set("remoteip", remoteIp);
    }

    const response = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
      },
    );

    if (!response.ok) {
      return { ok: false };
    }

    const data = (await response.json()) as TurnstileVerifyResponse;
    return { ok: data.success === true };
  } catch {
    return { ok: false };
  }
}
