import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { mkdir, readFile, unlink, writeFile } from "fs/promises";
import path from "path";

function isR2Configured(): boolean {
  return Boolean(
    process.env.R2_ACCOUNT_ID &&
      process.env.R2_ACCESS_KEY_ID &&
      process.env.R2_SECRET_ACCESS_KEY &&
      process.env.R2_BUCKET_NAME,
  );
}

function getR2Client(): S3Client {
  return new S3Client({
    region: "auto",
    endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY_ID!,
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
    },
  });
}

function getLocalFilePath(storageKey: string): string {
  const safeName = storageKey.replace(/[^a-zA-Z0-9._-]/g, "_");
  return path.join(process.cwd(), ".local-receipts", safeName);
}

/**
 * Saves receipt bytes to private Cloudflare R2 bucket (production)
 * or private local `.local-receipts/` directory (local dev without R2 keys).
 */
export async function savePrivateReceiptObject(params: {
  storageKey: string;
  body: Buffer;
  mimeType: string;
}): Promise<void> {
  if (isR2Configured()) {
    const client = getR2Client();
    await client.send(
      new PutObjectCommand({
        Bucket: process.env.R2_BUCKET_NAME!,
        Key: params.storageKey,
        Body: params.body,
        ContentType: params.mimeType,
      }),
    );
    return;
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("Cloudflare R2 storage is required in production.");
  }

  const filePath = getLocalFilePath(params.storageKey);
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, params.body);
}

export async function readPrivateReceiptObject(
  storageKey: string,
): Promise<Buffer | null> {
  if (isR2Configured()) {
    try {
      const client = getR2Client();
      const res = await client.send(
        new GetObjectCommand({
          Bucket: process.env.R2_BUCKET_NAME!,
          Key: storageKey,
        }),
      );
      if (!res.Body) return null;
      const bytes = await res.Body.transformToByteArray();
      return Buffer.from(bytes);
    } catch {
      return null;
    }
  }

  try {
    return await readFile(getLocalFilePath(storageKey));
  } catch {
    return null;
  }
}

export async function deletePrivateReceiptObject(
  storageKey: string,
): Promise<void> {
  if (isR2Configured()) {
    try {
      const client = getR2Client();
      await client.send(
        new DeleteObjectCommand({
          Bucket: process.env.R2_BUCKET_NAME!,
          Key: storageKey,
        }),
      );
    } catch {
      // Ignore missing object during cleanup
    }
    return;
  }

  try {
    await unlink(getLocalFilePath(storageKey));
  } catch {
    // Ignore missing local file
  }
}
