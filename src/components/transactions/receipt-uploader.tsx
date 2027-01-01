"use client";

import { useState } from "react";
import { ExternalLink, Paperclip, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";

export interface ReceiptItem {
  id: string;
  mimeType: string;
  sizeBytes: number;
}

export function ReceiptUploader({
  transactionId,
  initialReceipts,
}: {
  transactionId: string;
  initialReceipts: ReceiptItem[];
}) {
  const [receipts, setReceipts] = useState<ReceiptItem[]>(initialReceipts);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.set("transactionId", transactionId);
      fd.set("file", file);

      const res = await fetch("/api/receipts", {
        method: "POST",
        body: fd,
      });
      const body = (await res.json()) as {
        id?: string;
        mimeType?: string;
        sizeBytes?: number;
        error?: string;
      };

      if (!res.ok || !body.id) {
        setError(body.error ?? "আপলোড ব্যর্থ হয়েছে।");
      } else {
        setReceipts((prev) => [
          {
            id: body.id!,
            mimeType: body.mimeType ?? file.type,
            sizeBytes: body.sizeBytes ?? file.size,
          },
          ...prev,
        ]);
      }
    } catch {
      setError("নেটওয়ার্ক সমস্যার কারণে আপলোড ব্যর্থ হয়েছে।");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  async function handleDelete(id: string) {
    setError(null);
    try {
      const res = await fetch(`/api/receipts/${id}`, { method: "DELETE" });
      if (res.ok) {
        setReceipts((prev) => prev.filter((r) => r.id !== id));
      } else {
        setError("রশিদ মুছে ফেলা যায়নি।");
      }
    } catch {
      setError("নেটওয়ার্ক সমস্যার কারণে মুছা যায়নি।");
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-medium text-foreground">
          <Paperclip className="h-4 w-4 text-primary" />
          <span>রশিদের ছবি / PDF (সর্বোচ্চ ৫ MB)</span>
        </div>
        <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm font-medium hover:bg-muted">
          <Upload className="h-4 w-4" />
          <span>{uploading ? "আপলোড হচ্ছে..." : "ফাইল যুক্ত করুন"}</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            onChange={handleFileChange}
            disabled={uploading}
            className="sr-only"
          />
        </label>
      </div>

      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}

      {receipts.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          কোনো রশিদ যুক্ত করা হয়নি।
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {receipts.map((r) => (
            <li
              key={r.id}
              className="flex items-center justify-between gap-2 px-3 py-2 text-sm"
            >
              <a
                href={`/api/receipts/${r.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>
                  রশিদ ({Math.max(1, Math.round(r.sizeBytes / 1024))} KB)
                </span>
              </a>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="রশিদ মুছুন"
                onClick={() => handleDelete(r.id)}
              >
                <Trash2 className="h-4 w-4 text-destructive" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
