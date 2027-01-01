"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CloudOff, Send, Trash2 } from "lucide-react";
import { createTransactionAction } from "@/actions/transactions";
import { Button } from "@/components/ui/button";
import { BN } from "@/i18n/bn";
import {
  loadDrafts,
  onDraftsChanged,
  removeDraft,
  saveDraft,
  type TransactionDraft,
} from "@/lib/drafts";

/** Shows drafts waiting on this device and sends them once online. */
export function DraftOutbox({ userId }: { userId: string }) {
  const router = useRouter();
  const [drafts, setDrafts] = useState<TransactionDraft[]>([]);
  const [isSending, setIsSending] = useState(false);
  const sendingRef = useRef(false);

  const sendAll = useCallback(
    async (includeFailed: boolean) => {
      if (sendingRef.current || !navigator.onLine) return;
      sendingRef.current = true;
      setIsSending(true);
      let sent = 0;
      try {
        for (const draft of loadDrafts(userId)) {
          if (draft.error && !includeFailed) continue;
          const fd = new FormData();
          for (const [k, v] of Object.entries(draft.fields)) fd.set(k, v);
          const res = await createTransactionAction({ status: "idle" }, fd);
          if (res.status === "success" || res.duplicate) {
            removeDraft(userId, draft.id);
            sent += 1;
          } else {
            saveDraft(userId, { ...draft, error: res.message });
          }
        }
      } catch {
        // Still offline: everything unsent stays on the device.
      } finally {
        sendingRef.current = false;
        setIsSending(false);
        if (sent > 0) router.refresh();
      }
    },
    [router, userId],
  );

  useEffect(() => {
    const refresh = () => setDrafts(loadDrafts(userId));
    const onOnline = () => void sendAll(false);
    refresh();
    onOnline();
    window.addEventListener("online", onOnline);
    const unsubscribe = onDraftsChanged(refresh);
    return () => {
      window.removeEventListener("online", onOnline);
      unsubscribe();
    };
  }, [sendAll, userId]);

  if (drafts.length === 0) return null;

  return (
    <section
      aria-label={BN.drafts.title}
      className="mb-5 space-y-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm"
    >
      <div className="flex items-start gap-2">
        <CloudOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <div>
          <p className="font-semibold text-foreground">{BN.drafts.title}</p>
          <p className="text-xs text-muted-foreground">{BN.drafts.hint}</p>
        </div>
      </div>
      <ul className="space-y-2">
        {drafts.map((d) => (
          <li key={d.id} className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate font-medium text-foreground">
                {d.fields.amount} · {d.fields.note || BN.drafts.noNote}
              </p>
              {d.error ? (
                <p role="alert" className="text-xs text-destructive">
                  {d.error}
                </p>
              ) : null}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={isSending}
              aria-label={`${d.fields.note || d.fields.amount}: ${BN.app.delete}`}
              onClick={() => {
                if (window.confirm(BN.drafts.confirmDelete)) {
                  removeDraft(userId, d.id);
                }
              }}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </Button>
          </li>
        ))}
      </ul>
      <Button
        type="button"
        size="sm"
        disabled={isSending}
        onClick={() => void sendAll(true)}
      >
        <Send className="h-4 w-4" aria-hidden="true" />
        <span>{isSending ? BN.app.loading : BN.drafts.sendNow}</span>
      </Button>
    </section>
  );
}
