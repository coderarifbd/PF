import { Resend } from "resend";

export interface SendEmailInput {
  to: string;
  subject: string;
  html: string;
  text: string;
}

/**
 * Sends transactional email via Resend when RESEND_API_KEY is configured.
 * In local development (without RESEND_API_KEY), logs the email and action link
 * cleanly to the server console so flows can be tested without a live domain.
 */
export async function sendTransactionalEmail(
  input: SendEmailInput,
): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  const from =
    process.env.EMAIL_FROM ?? "আমার হিসাব <noreply@amarhisab.local>";

  if (!apiKey) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "RESEND_API_KEY is required in production to send transactional emails.",
      );
    }

    // Local development logger (never runs in production)
    console.info(
      [
        "",
        "================ [DEV EMAIL LOGGER] ================",
        `To:      ${input.to}`,
        `From:    ${from}`,
        `Subject: ${input.subject}`,
        "----------------------------------------------------",
        input.text,
        "====================================================",
        "",
      ].join("\n"),
    );
    return;
  }

  const resend = new Resend(apiKey);
  const { error } = await resend.emails.send({
    from,
    to: input.to,
    subject: input.subject,
    html: input.html,
    text: input.text,
  });

  if (error) {
    throw new Error(`Failed to send email via Resend: ${error.name}`);
  }
}

export function buildVerificationEmail(params: {
  name: string;
  url: string;
}): Omit<SendEmailInput, "to"> {
  const safeName = params.name.trim() || "ব্যবহারকারী";
  return {
    subject: "আমার হিসাব — আপনার ইমেইল যাচাই করুন",
    text: [
      `আসসালামু আলাইকুম ${safeName},`,
      "",
      "আমার হিসাব অ্যাপে স্বাগতম। আপনার অ্যাকাউন্ট চালু করতে নিচের লিংকে ক্লিক করে ইমেইল যাচাই করুন:",
      params.url,
      "",
      "আপনি যদি এই অ্যাকাউন্ট তৈরি না করে থাকেন, তবে এই ইমেইলটি উপেক্ষা করুন।",
    ].join("\n"),
    html: `
      <div style="font-family: sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; color: #0f172a;">
        <h2 style="color: #0f766e; margin-bottom: 12px;">আমার হিসাব</h2>
        <p>আসসালামু আলাইকুম ${escapeHtml(safeName)},</p>
        <p>আপনার অ্যাকাউন্ট চালু করতে নিচের বাটনে ক্লিক করে ইমেইল যাচাই করুন:</p>
        <p style="margin: 24px 0;">
          <a href="${escapeHtml(params.url)}" style="background: #0f766e; color: #ffffff; padding: 12px 20px; border-radius: 8px; text-decoration: none; display: inline-block; font-weight: 600;">
            ইমেইল যাচাই করুন
          </a>
        </p>
        <p style="font-size: 13px; color: #475569;">বাটন কাজ না করলে এই লিংকটি কপি করে ব্রাউজারে খুলুন:<br/>${escapeHtml(params.url)}</p>
        <p style="font-size: 12px; color: #64748b; margin-top: 24px;">আপনি যদি এই অনুরোধ না করে থাকেন, তবে ইমেইলটি উপেক্ষা করুন।</p>
      </div>
    `,
  };
}

export function buildPasswordResetEmail(params: {
  name: string;
  url: string;
}): Omit<SendEmailInput, "to"> {
  const safeName = params.name.trim() || "ব্যবহারকারী";
  return {
    subject: "আমার হিসাব — পাসওয়ার্ড রিসেট করুন",
    text: [
      `আসসালামু আলাইকুম ${safeName},`,
      "",
      "আপনার পাসওয়ার্ড রিসেট করার জন্য নিচের লিংকে ক্লিক করুন। এই লিংকটি ৩০ মিনিট পর মেয়াদোত্তীর্ণ হবে এবং একবারই ব্যবহার করা যাবে:",
      params.url,
      "",
      "পাসওয়ার্ড পরিবর্তন করলে আপনার সব ডিভাইস থেকে লগআউট হয়ে যাবে।",
      "আপনি যদি এই অনুরোধ না করে থাকেন, তবে ইমেইলটি উপেক্ষা করুন।",
    ].join("\n"),
    html: `
      <div style="font-family: sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; color: #0f172a;">
        <h2 style="color: #0f766e; margin-bottom: 12px;">আমার হিসাব</h2>
        <p>আসসালামু আলাইকুম ${escapeHtml(safeName)},</p>
        <p>নতুন পাসওয়ার্ড সেট করতে নিচের বাটনে ক্লিক করুন। লিংকটির মেয়াদ <strong>৩০ মিনিট</strong> এবং এটি একবারই ব্যবহার করা যাবে:</p>
        <p style="margin: 24px 0;">
          <a href="${escapeHtml(params.url)}" style="background: #0f766e; color: #ffffff; padding: 12px 20px; border-radius: 8px; text-decoration: none; display: inline-block; font-weight: 600;">
            পাসওয়ার্ড রিসেট করুন
          </a>
        </p>
        <p style="font-size: 13px; color: #475569;">বাটন কাজ না করলে এই লিংকটি কপি করে ব্রাউজারে খুলুন:<br/>${escapeHtml(params.url)}</p>
        <p style="font-size: 12px; color: #64748b; margin-top: 24px;">পাসওয়ার্ড রিসেট করলে আপনার সব ডিভাইস থেকে লগআউট হয়ে যাবে।</p>
      </div>
    `,
  };
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
