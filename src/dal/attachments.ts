import { randomUUID } from "crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { attachments, auditLog, transactions } from "@/db/schema";
import { USER_LIMITS } from "@/domain/limits";
import {
  deletePrivateReceiptObject,
  savePrivateReceiptObject,
} from "@/lib/storage";
import { withUserDb, type AuthenticatedUser } from "./context";

export type AttachmentRecord = typeof attachments.$inferSelect;

export async function listTransactionAttachments(
  transactionId: string,
  user?: AuthenticatedUser,
): Promise<AttachmentRecord[]> {
  return withUserDb(async (tx, userId) => {
    return tx
      .select()
      .from(attachments)
      .where(
        and(
          eq(attachments.userId, userId),
          eq(attachments.transactionId, transactionId),
        ),
      )
      .orderBy(desc(attachments.createdAt));
  }, user);
}

export async function getAttachmentById(
  attachmentId: string,
  user?: AuthenticatedUser,
): Promise<AttachmentRecord | null> {
  return withUserDb(async (tx, userId) => {
    const rows = await tx
      .select()
      .from(attachments)
      .where(
        and(eq(attachments.userId, userId), eq(attachments.id, attachmentId)),
      )
      .limit(1);
    return rows[0] ?? null;
  }, user);
}

export async function uploadTransactionReceipt(
  input: {
    transactionId: string;
    mimeType: string;
    bytes: Buffer;
  },
  user?: AuthenticatedUser,
): Promise<
  | { ok: true; attachment: AttachmentRecord }
  | {
      ok: false;
      reason:
        | "INVALID_TYPE"
        | "FILE_TOO_LARGE"
        | "QUOTA_EXCEEDED"
        | "TX_NOT_FOUND";
    }
> {
  const allowedMimes: readonly string[] = USER_LIMITS.allowedReceiptMimeTypes;
  if (!allowedMimes.includes(input.mimeType)) {
    return { ok: false, reason: "INVALID_TYPE" };
  }
  if (
    input.bytes.length === 0 ||
    input.bytes.length > USER_LIMITS.maxReceiptFileSizeBytes
  ) {
    return { ok: false, reason: "FILE_TOO_LARGE" };
  }

  return withUserDb(async (tx, userId) => {
    const txRow = (
      await tx
        .select({ id: transactions.id })
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            eq(transactions.id, input.transactionId),
          ),
        )
        .limit(1)
    )[0];

    if (!txRow) {
      return { ok: false, reason: "TX_NOT_FOUND" };
    }

    const usageRow = (
      await tx
        .select({
          totalBytes: sql<string>`COALESCE(SUM(${attachments.sizeBytes}), 0)`,
        })
        .from(attachments)
        .where(eq(attachments.userId, userId))
    )[0];

    const usedBytes = Number(usageRow?.totalBytes ?? 0);
    if (usedBytes + input.bytes.length > USER_LIMITS.maxReceiptStoragePerUserBytes) {
      return { ok: false, reason: "QUOTA_EXCEEDED" };
    }

    const ext =
      input.mimeType === "image/png"
        ? "png"
        : input.mimeType === "image/webp"
          ? "webp"
          : input.mimeType === "application/pdf"
            ? "pdf"
            : "jpg";

    const storageKey = `receipts/${userId}/${randomUUID()}.${ext}`;
    await savePrivateReceiptObject({
      storageKey,
      body: input.bytes,
      mimeType: input.mimeType,
    });

    const [created] = await tx
      .insert(attachments)
      .values({
        userId,
        transactionId: txRow.id,
        storageKey,
        mimeType: input.mimeType,
        sizeBytes: input.bytes.length,
      })
      .returning();

    if (!created) {
      await deletePrivateReceiptObject(storageKey);
      throw new Error("Failed to save attachment metadata.");
    }

    await tx.insert(auditLog).values({
      userId,
      entityType: "attachment",
      entityId: created.id,
      action: "create",
      beforeJson: null,
      afterJson: created,
    });

    return { ok: true, attachment: created };
  }, user);
}

export async function deleteAttachmentById(
  attachmentId: string,
  user?: AuthenticatedUser,
): Promise<{ ok: boolean }> {
  const deleted = await withUserDb(async (tx, userId) => {
    const existing = (
      await tx
        .select()
        .from(attachments)
        .where(
          and(eq(attachments.userId, userId), eq(attachments.id, attachmentId)),
        )
        .limit(1)
    )[0];

    if (!existing) return null;

    await tx
      .delete(attachments)
      .where(
        and(eq(attachments.userId, userId), eq(attachments.id, existing.id)),
      );

    await tx.insert(auditLog).values({
      userId,
      entityType: "attachment",
      entityId: existing.id,
      action: "hard_delete",
      beforeJson: existing,
      afterJson: null,
    });

    return existing;
  }, user);

  if (!deleted) return { ok: false };
  await deletePrivateReceiptObject(deleted.storageKey);
  return { ok: true };
}
