import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireActiveUser } from "@/dal/context";
import { uploadTransactionReceipt } from "@/dal/attachments";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  let user;
  try {
    user = await requireActiveUser();
  } catch {
    return NextResponse.json({ error: "অনুমোদিত নয়।" }, { status: 401 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "ফাইল পড়া যায়নি।" }, { status: 400 });
  }

  const transactionId = formData.get("transactionId");
  const file = formData.get("file");

  if (
    typeof transactionId !== "string" ||
    !z.string().uuid().safeParse(transactionId).success
  ) {
    return NextResponse.json({ error: "লেনদেন সঠিক নয়।" }, { status: 400 });
  }

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "কোনো ফাইল পাওয়া যায়নি।" }, { status: 400 });
  }

  const arrayBuffer = await file.arrayBuffer();
  const bytes = Buffer.from(arrayBuffer);

  const res = await uploadTransactionReceipt(
    {
      transactionId,
      mimeType: file.type,
      bytes,
    },
    user,
  );

  if (!res.ok) {
    const map = {
      INVALID_TYPE: {
        status: 400,
        error: "শুধুমাত্র JPG, PNG, WebP বা PDF ফাইল আপলোড করা যাবে।",
      },
      FILE_TOO_LARGE: {
        status: 400,
        error: "ফাইলের সাইজ ৫ MB-এর কম হতে হবে।",
      },
      QUOTA_EXCEEDED: {
        status: 400,
        error: "আপনার রশিদ স্টোরেজ সীমা (১০০ MB) পূর্ণ হয়ে গেছে।",
      },
      TX_NOT_FOUND: {
        status: 404,
        error: "লেনদেন পাওয়া যায়নি।",
      },
    } as const;
    const info = map[res.reason];
    return NextResponse.json({ error: info.error }, { status: info.status });
  }

  return NextResponse.json(
    {
      id: res.attachment.id,
      mimeType: res.attachment.mimeType,
      sizeBytes: res.attachment.sizeBytes,
    },
    { status: 201, headers: { "Cache-Control": "private, no-store" } },
  );
}
