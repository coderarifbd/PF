/**
 * Single configuration file for per-user limits and operational safeguards.
 */
export const USER_LIMITS = {
  /** Maximum size of a single receipt image in bytes (5 MB) */
  maxReceiptFileSizeBytes: 5 * 1024 * 1024,
  /** Maximum total receipt storage per user in bytes (100 MB) */
  maxReceiptStoragePerUserBytes: 100 * 1024 * 1024,
  /** Allowed MIME types for receipt uploads */
  allowedReceiptMimeTypes: [
    "image/jpeg",
    "image/png",
    "image/webp",
    "application/pdf",
  ] as const,
  /** Maximum rows accepted in a single CSV import */
  maxCsvImportRows: 2_000,
  /** Maximum page size for paginated lists */
  maxPageSize: 100,
  defaultPageSize: 25,
  /** Account deletion grace period in days */
  accountDeletionGraceDays: 7,
  /** How recent a Google login must be to count as proof for deletion */
  freshLoginSeconds: 10 * 60,
  /** Password reset token lifetime in seconds (30 minutes) */
  passwordResetExpirySeconds: 30 * 60,
  /** Email verification resend cooldown in seconds */
  verificationResendCooldownSeconds: 60,
} as const;
