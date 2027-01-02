import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { mkdir, readFile, unlink, writeFile } from "fs/promises";
import path from "path";

interface S3StorageConfig {
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
}

function getS3Config(): S3StorageConfig | null {
  // 1. Generic S3-compatible config (Backblaze B2, Supabase Storage, etc.)
  const s3Endpoint = process.env.S3_ENDPOINT?.trim();
  const s3AccessKey = process.env.S3_ACCESS_KEY_ID?.trim();
  const s3SecretKey = process.env.S3_SECRET_ACCESS_KEY?.trim();
  const s3Bucket = process.env.S3_BUCKET_NAME?.trim();

  if (s3Endpoint && s3AccessKey && s3SecretKey && s3Bucket) {
    const normalizedEndpoint = s3Endpoint.startsWith("http")
      ? s3Endpoint
      : `https://${s3Endpoint}`;
    // Auto-extract region from Backblaze B2 endpoint e.g. s3.us-west-004.backblazeb2.com
    const b2RegionMatch = /s3\.([a-z0-9-]+)\.backblazeb2\.com/i.exec(
      normalizedEndpoint,
    );
    const region =
      process.env.S3_REGION?.trim() || b2RegionMatch?.[1] || "us-east-1";

    return {
      endpoint: normalizedEndpoint,
      region,
      accessKeyId: s3AccessKey,
      secretAccessKey: s3SecretKey,
      bucket: s3Bucket,
    };
  }

  // 2. Cloudflare R2 fallback config
  const r2Account = process.env.R2_ACCOUNT_ID?.trim();
  const r2AccessKey = process.env.R2_ACCESS_KEY_ID?.trim();
  const r2SecretKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  const r2Bucket = process.env.R2_BUCKET_NAME?.trim();

  if (r2Account && r2AccessKey && r2SecretKey && r2Bucket) {
    return {
      endpoint: `https://${r2Account}.r2.cloudflarestorage.com`,
      region: "auto",
      accessKeyId: r2AccessKey,
      secretAccessKey: r2SecretKey,
      bucket: r2Bucket,
    };
  }

  return null;
}

function getS3Client(cfg: S3StorageConfig): S3Client {
  return new S3Client({
    region: cfg.region,
    endpoint: cfg.endpoint,
    forcePathStyle: true,
    credentials: {
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
    },
  });
}

function getLocalFilePath(storageKey: string): string {
  const safeName = storageKey.replace(/[^a-zA-Z0-9._-]/g, "_");
  return path.join(process.cwd(), ".local-receipts", safeName);
}

/**
 * Saves receipt bytes to private S3-compatible bucket (Backblaze B2 / Cloudflare R2)
 * or private local `.local-receipts/` directory in local dev when unconfigured.
 */
export async function savePrivateReceiptObject(params: {
  storageKey: string;
  body: Buffer;
  mimeType: string;
}): Promise<void> {
  const cfg = getS3Config();
  if (cfg) {
    const client = getS3Client(cfg);
    await client.send(
      new PutObjectCommand({
        Bucket: cfg.bucket,
        Key: params.storageKey,
        Body: params.body,
        ContentType: params.mimeType,
      }),
    );
    return;
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "Private S3/B2 receipt storage environment variables are required in production.",
    );
  }

  const filePath = getLocalFilePath(params.storageKey);
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, params.body);
}

export async function readPrivateReceiptObject(
  storageKey: string,
): Promise<Buffer | null> {
  const cfg = getS3Config();
  if (cfg) {
    try {
      const client = getS3Client(cfg);
      const res = await client.send(
        new GetObjectCommand({
          Bucket: cfg.bucket,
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

/** Best-effort cleanup: a file that cannot be deleted is ignored. */
export async function deletePrivateReceiptObject(
  storageKey: string,
): Promise<void> {
  try {
    await deletePrivateReceiptObjectOrThrow(storageKey);
  } catch {
    // Ignore failures during cleanup
  }
}

/** Succeeds only when the file is gone. An already missing file is fine. */
export async function deletePrivateReceiptObjectOrThrow(
  storageKey: string,
): Promise<void> {
  const cfg = getS3Config();
  if (cfg) {
    // S3 reports success for a key that does not exist
    await getS3Client(cfg).send(
      new DeleteObjectCommand({ Bucket: cfg.bucket, Key: storageKey }),
    );
    return;
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("Private receipt storage is not configured.");
  }

  try {
    await unlink(getLocalFilePath(storageKey));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}
