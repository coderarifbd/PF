/**
 * Transactions typed while the connection was down. They stay on this device
 * (per user) until the server confirms them, and logout clears them.
 */
export interface TransactionDraft {
  /** Also the idempotency key, so sending twice still creates one record */
  id: string;
  fields: Record<string, string>;
  savedAt: string;
  error?: string;
}

const EVENT = "pf-drafts-changed";
const storageKey = (userId: string) => `pf-drafts:${userId}`;

export function loadDrafts(userId: string): TransactionDraft[] {
  try {
    const parsed: unknown = JSON.parse(
      window.localStorage.getItem(storageKey(userId)) ?? "[]",
    );
    return Array.isArray(parsed) ? (parsed as TransactionDraft[]) : [];
  } catch {
    return [];
  }
}

/** Returns false when the browser refuses to store it (private mode, full). */
function store(userId: string, drafts: TransactionDraft[]): boolean {
  try {
    window.localStorage.setItem(storageKey(userId), JSON.stringify(drafts));
  } catch {
    return false;
  }
  window.dispatchEvent(new Event(EVENT));
  return true;
}

export function saveDraft(userId: string, draft: TransactionDraft): boolean {
  const others = loadDrafts(userId).filter((d) => d.id !== draft.id);
  return store(userId, [...others, draft]);
}

export function removeDraft(userId: string, id: string): void {
  store(
    userId,
    loadDrafts(userId).filter((d) => d.id !== id),
  );
}

export function onDraftsChanged(callback: () => void): () => void {
  window.addEventListener(EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}
