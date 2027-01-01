"use client";

import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import { Pencil, Trash2 } from "lucide-react";
import type { ActionResult } from "@/actions/accounts";
import { Button } from "@/components/ui/button";
import { BN } from "@/i18n/bn";

/**
 * Edit and delete controls for one saved record. `children` are the edit fields.
 * Typed values stay on screen when saving fails.
 */
export function RecordActions({
  label,
  onSave,
  onDelete,
  confirmDelete,
  children,
}: {
  /** Name of the record, for screen readers */
  label: string;
  onSave: (prev: ActionResult, formData: FormData) => Promise<ActionResult>;
  onDelete: () => Promise<ActionResult>;
  confirmDelete: string;
  children: ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const [result, setResult] = useState<ActionResult>({ status: "idle" });
  const [isPending, startTransition] = useTransition();

  function run(action: () => Promise<ActionResult>, closeOnSuccess: boolean) {
    setResult({ status: "idle" });
    startTransition(async () => {
      let res: ActionResult;
      try {
        res = await action();
      } catch {
        res = { status: "error", message: BN.auth.genericError };
      }
      // A server redirect resolves without a result.
      if (!res) return;
      setResult(res);
      if (closeOnSuccess && res.status === "success") setEditing(false);
    });
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    run(() => onSave({ status: "idle" }, formData), true);
  }

  return (
    <div className="w-full space-y-3">
      {editing ? (
        <form
          onSubmit={handleSubmit}
          className="space-y-3 rounded-lg border border-border bg-muted/30 p-3.5"
        >
          <div className="grid gap-3 sm:grid-cols-2">{children}</div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" disabled={isPending}>
              {isPending ? BN.app.loading : BN.app.save}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isPending}
              onClick={() => {
                setEditing(false);
                setResult({ status: "idle" });
              }}
            >
              {BN.app.cancel}
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={isPending}
            aria-label={`${label}: ${BN.app.edit}`}
            onClick={() => {
              setResult({ status: "idle" });
              setEditing(true);
            }}
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
            <span>{BN.app.edit}</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={isPending}
            aria-label={`${label}: ${BN.app.delete}`}
            className="text-destructive hover:text-destructive"
            onClick={() => {
              if (window.confirm(confirmDelete)) run(onDelete, false);
            }}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>{BN.app.delete}</span>
          </Button>
        </div>
      )}

      {result.message ? (
        <p
          role={result.status === "error" ? "alert" : "status"}
          className={
            result.status === "error"
              ? "text-xs text-destructive"
              : "text-xs text-primary"
          }
        >
          {result.message}
        </p>
      ) : null}
    </div>
  );
}
