"use client";

import { useEffect, useState, useTransition, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import { Camera, Delete, Wand2, X } from "lucide-react";
import {
  createTransactionAction,
  type TxActionResult,
} from "@/actions/transactions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BN } from "@/i18n/bn";
import type { TransactionTemplate } from "@/dal/transactions";
import { parseEntryText } from "@/domain/entry-parser";
import {
  formatMoney,
  toBanglaDigits,
  type CurrencyCode,
  type DigitStyle,
} from "@/domain/format";
import { USER_LIMITS } from "@/domain/limits";
import { RATE_SCALE } from "@/domain/money";
import { saveDraft } from "@/lib/drafts";
import { cn } from "@/lib/utils";

export interface QuickAddAccountOption {
  id: string;
  name: string;
  currency: CurrencyCode;
  type: string;
}

export interface QuickAddCategoryOption {
  id: string;
  name: string;
  kind: "income" | "expense";
  parentId: string | null;
  color: string;
}

export interface QuickAddInitialValues {
  mode?: "expense" | "income" | "transfer";
  amount?: string;
  accountId?: string;
  categoryId?: string;
  note?: string;
  tags?: string;
}

function makeIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `tx-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Returns an error message, or null when the receipt was stored. */
async function uploadReceipt(
  transactionId: string,
  file: File,
): Promise<string | null> {
  try {
    const fd = new FormData();
    fd.set("transactionId", transactionId);
    fd.set("file", file);
    const res = await fetch("/api/receipts", { method: "POST", body: fd });
    if (res.ok) return null;
    const body = (await res.json().catch(() => null)) as {
      error?: string;
    } | null;
    return body?.error ?? BN.auth.genericError;
  } catch {
    return BN.auth.genericError;
  }
}

const KEYPAD_KEYS = [
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  ".",
  "0",
  "BACK",
] as const;

export function QuickAddForm({
  userId,
  templates,
  accounts,
  categories,
  recentCategoryIds,
  defaultAccountId,
  defaultDate,
  mainCurrency,
  defaultUsdRateMicros,
  digitStyle,
  initial,
}: {
  userId: string;
  templates: TransactionTemplate[];
  accounts: QuickAddAccountOption[];
  categories: QuickAddCategoryOption[];
  recentCategoryIds: string[];
  defaultAccountId: string;
  defaultDate: string;
  mainCurrency: CurrencyCode;
  defaultUsdRateMicros: number;
  digitStyle: DigitStyle;
  initial?: QuickAddInitialValues;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [mode, setMode] = useState<"expense" | "income" | "transfer">(
    initial?.mode ?? "expense",
  );
  const [amount, setAmount] = useState(initial?.amount ?? "");
  const [receivedAmount, setReceivedAmount] = useState("");
  const [fee, setFee] = useState("");
  const [accountId, setAccountId] = useState(
    initial?.accountId || defaultAccountId || accounts[0]?.id || "",
  );
  const [toAccountId, setToAccountId] = useState(
    accounts.find((a) => a.id !== (initial?.accountId || defaultAccountId))
      ?.id ||
      accounts[0]?.id ||
      "",
  );
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? "");
  const [dhakaDate, setDhakaDate] = useState(defaultDate);
  const [exchangeRate, setExchangeRate] = useState(
    (defaultUsdRateMicros / RATE_SCALE).toFixed(2),
  );
  const [note, setNote] = useState(initial?.note ?? "");
  const [tags, setTags] = useState(initial?.tags ?? "");
  const [idempotencyKey, setIdempotencyKey] = useState(makeIdempotencyKey);
  const [result, setResult] = useState<TxActionResult>({ status: "idle" });
  const [entryText, setEntryText] = useState("");
  const [fillResult, setFillResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  // Set when saving failed without an answer from the server.
  const [canKeepDraft, setCanKeepDraft] = useState(false);
  const [receipt, setReceipt] = useState<File | null>(null);
  const [receiptError, setReceiptError] = useState<string | null>(null);
  // Set when the transaction was saved but its receipt was not uploaded.
  const [pendingReceipt, setPendingReceipt] = useState<{
    transactionId: string;
    addAnother: boolean;
  } | null>(null);

  const selectedAccount = accounts.find((a) => a.id === accountId);
  const selectedToAccount = accounts.find((a) => a.id === toAccountId);
  const isCrossCurrencyTransfer =
    mode === "transfer" &&
    selectedAccount &&
    selectedToAccount &&
    selectedAccount.currency !== selectedToAccount.currency;

  const isForeignSingle =
    mode !== "transfer" &&
    selectedAccount &&
    selectedAccount.currency !== mainCurrency;

  // Sort categories with recently used ones FIRST
  const kindCategories = categories
    .filter((c) => c.kind === (mode === "income" ? "income" : "expense"))
    .sort((a, b) => {
      const idxA = recentCategoryIds.indexOf(a.id);
      const idxB = recentCategoryIds.indexOf(b.id);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return 0;
    });

  const quickCategoryPills = kindCategories.slice(0, 8);

  function handleKeypadPress(key: (typeof KEYPAD_KEYS)[number]) {
    if (key === "BACK") {
      setAmount((prev) => prev.slice(0, -1));
      return;
    }
    if (key === ".") {
      setAmount((prev) => {
        if (prev.includes(".")) return prev;
        return prev === "" ? "0." : `${prev}.`;
      });
      return;
    }
    setAmount((prev) => {
      const parts = prev.split(".");
      if (parts[1] && parts[1].length >= 2) return prev;
      return `${prev}${key}`;
    });
  }

  function fillFromText(text: string) {
    const parsed = parseEntryText(text, {
      accounts,
      categories,
      today: defaultDate,
    });
    if (!parsed.ok) {
      const messages = {
        EMPTY: BN.entry.empty,
        SECRET: BN.entry.secret,
        NO_AMOUNT: BN.entry.noAmount,
        UNKNOWN_SMS: BN.entry.unknownSms,
      };
      setFillResult({ ok: false, message: messages[parsed.reason] });
      return;
    }

    const { entry } = parsed;
    setMode(entry.mode);
    setAmount(entry.amount);
    setFee(entry.fee);
    setReceivedAmount("");
    setNote(entry.note);
    setDhakaDate(entry.dhakaDate);
    setCategoryId(entry.categoryId ?? "");
    if (entry.accountId) setAccountId(entry.accountId);
    if (entry.toAccountId) setToAccountId(entry.toAccountId);
    setIdempotencyKey(
      entry.trxId ? `trx:${entry.trxId}` : makeIdempotencyKey(),
    );
    setResult({ status: "idle" });
    setEntryText("");

    const accountUnclear =
      !entry.accountId || (entry.mode === "transfer" && !entry.toAccountId);
    setFillResult({
      ok: true,
      message: accountUnclear ? BN.entry.filledCheckAccount : BN.entry.filled,
    });
  }

  // Text shared from another app arrives after "#", which browsers never send
  // to the server. See public/sw.js.
  useEffect(() => {
    const shared = /^#text=(.+)$/.exec(window.location.hash)?.[1];
    if (!shared) return;
    window.history.replaceState(null, "", window.location.pathname);
    try {
      fillFromText(decodeURIComponent(shared));
    } catch {
      setFillResult({ ok: false, message: BN.entry.noAmount });
    }
    // Runs once for the text this page was opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function applyTemplate(t: TransactionTemplate) {
    setMode(t.type);
    setAmount((t.amountMinor / 100).toFixed(2));
    setAccountId(t.accountId);
    setCategoryId(t.categoryId ?? "");
    setNote(t.note ?? "");
    setDhakaDate(defaultDate);
    setIdempotencyKey(makeIdempotencyKey());
    setResult({ status: "idle" });
    setFillResult({ ok: true, message: BN.entry.filled });
  }

  function handleReceiptChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const allowed: readonly string[] = USER_LIMITS.allowedReceiptMimeTypes;
    if (!allowed.includes(file.type)) {
      setReceiptError(BN.transactions.receiptInvalidType);
      return;
    }
    if (file.size > USER_LIMITS.maxReceiptFileSizeBytes) {
      setReceiptError(BN.transactions.receiptTooLarge);
      return;
    }
    setReceiptError(null);
    setReceipt(file);
  }

  function finishSave(addAnother: boolean) {
    setFillResult(null);
    setCanKeepDraft(false);
    setPendingReceipt(null);
    setReceipt(null);
    setReceiptError(null);
    if (addAnother) {
      setAmount("");
      setReceivedAmount("");
      setFee("");
      setNote("");
      setTags("");
      setIdempotencyKey(makeIdempotencyKey());
    } else {
      router.push("/transactions");
      router.refresh();
    }
  }

  async function uploadThenFinish(
    transactionId: string,
    file: File,
    addAnother: boolean,
  ) {
    const error = await uploadReceipt(transactionId, file);
    if (error) {
      setReceiptError(error);
      setPendingReceipt({ transactionId, addAnother });
    } else {
      finishSave(addAnother);
    }
  }

  function collectFields(): Record<string, string> {
    return {
      mode,
      accountId,
      toAccountId,
      categoryId,
      amount,
      receivedAmount: isCrossCurrencyTransfer ? receivedAmount : "",
      fee: mode === "transfer" ? fee : "",
      exchangeRate: isForeignSingle ? exchangeRate : "",
      dhakaDate,
      note,
      tags,
      idempotencyKey,
    };
  }

  function keepDraft() {
    const kept = saveDraft(userId, {
      id: idempotencyKey,
      fields: collectFields(),
      savedAt: new Date().toISOString(),
    });
    if (!kept) {
      setResult({ status: "error", message: BN.drafts.storeFailed });
      return;
    }
    setResult({ status: "idle" });
    finishSave(true);
  }

  function submitForm(addAnother: boolean) {
    setResult({ status: "idle" });
    setCanKeepDraft(false);
    const fd = new FormData();
    for (const [k, v] of Object.entries(collectFields())) fd.set(k, v);

    startTransition(async () => {
      try {
        const res = await createTransactionAction({ status: "idle" }, fd);
        setResult(res);
        if (res.status === "success") {
          if (mode !== "transfer" && receipt && res.transactionId) {
            await uploadThenFinish(res.transactionId, receipt, addAnother);
          } else {
            finishSave(addAnother);
          }
        }
      } catch {
        // Weak internet: preserve all typed data AND keep same idempotencyKey for safe retry!
        setResult({ status: "error", message: BN.drafts.noConnection });
        setCanKeepDraft(true);
      }
    });
  }

  // The transaction is already saved here, so the form must not be sent again.
  if (pendingReceipt && receipt) {
    return (
      <div className="space-y-4 rounded-xl border border-border bg-card p-4">
        <div role="alert" className="space-y-1 text-sm">
          <p className="font-semibold text-foreground">
            {BN.transactions.receiptUploadFailed}
          </p>
          {receiptError ? (
            <p className="text-destructive">{receiptError}</p>
          ) : null}
          <p className="truncate text-xs text-muted-foreground">
            {receipt.name}
          </p>
        </div>
        <div className="flex flex-col gap-2.5 sm:flex-row">
          <Button
            type="button"
            className="flex-1"
            disabled={isPending}
            onClick={() =>
              startTransition(() =>
                uploadThenFinish(
                  pendingReceipt.transactionId,
                  receipt,
                  pendingReceipt.addAnother,
                ),
              )
            }
          >
            {isPending ? BN.app.loading : BN.transactions.receiptRetry}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="flex-1"
            disabled={isPending}
            onClick={() => finishSave(pendingReceipt.addAnother)}
          >
            {BN.transactions.receiptSkip}
          </Button>
        </div>
      </div>
    );
  }

  const currencySymbol = selectedAccount?.currency === "USD" ? "$" : "৳";

  return (
    <div className="space-y-5">
      {/* Fill from text or SMS */}
      <div className="space-y-2.5 rounded-xl border border-border bg-card p-4">
        <Label htmlFor="entry-text">{BN.entry.label}</Label>
        <textarea
          id="entry-text"
          rows={2}
          maxLength={1000}
          value={entryText}
          onChange={(e) => setEntryText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              fillFromText(entryText);
            }
          }}
          placeholder={BN.entry.placeholder}
          className="w-full resize-y rounded-lg border border-border bg-background px-3 py-2.5 text-base text-foreground placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => fillFromText(entryText)}
        >
          <Wand2 className="h-4 w-4" aria-hidden="true" />
          <span>{BN.entry.fillButton}</span>
        </Button>
        {fillResult ? (
          <p
            role={fillResult.ok ? "status" : "alert"}
            className={cn(
              "text-xs",
              fillResult.ok ? "text-primary" : "text-destructive",
            )}
          >
            {fillResult.message}
          </p>
        ) : null}

        {templates.length > 0 ? (
          <div className="space-y-1.5 border-t border-border pt-3">
            <p className="text-xs text-muted-foreground">
              {BN.entry.templatesTitle}
            </p>
            <div className="flex flex-wrap gap-2">
              {templates.map((t) => (
                <button
                  key={`${t.type}-${t.accountId}-${t.categoryId}-${t.amountMinor}-${t.note}`}
                  type="button"
                  onClick={() => applyTemplate(t)}
                  className="inline-flex min-h-[44px] max-w-full cursor-pointer items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
                >
                  <span className="truncate">{t.note || t.categoryName}</span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    {formatMoney(t.amountMinor, {
                      currency: t.currency,
                      digitStyle,
                      hideDecimals: t.amountMinor % 100 === 0,
                    })}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      {/* Type Switcher */}
      <div className="grid grid-cols-3 gap-1 rounded-xl border border-border bg-card p-1">
        {(
          [
            { key: "expense", label: BN.transactions.typeExpense },
            { key: "income", label: BN.transactions.typeIncome },
            { key: "transfer", label: BN.transactions.typeTransfer },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => {
              setMode(tab.key);
              setCategoryId("");
              setResult({ status: "idle" });
            }}
            className={cn(
              "min-h-[44px] rounded-lg text-sm font-semibold transition-colors cursor-pointer",
              mode === tab.key
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Amount Input + Large Number Pad */}
      <div className="rounded-xl border border-border bg-card p-4 space-y-3">
        <div className="space-y-1">
          <Label htmlFor="quick-amount">
            {mode === "transfer"
              ? `${BN.transactions.sentAmountLabel} (${selectedAccount?.currency ?? "BDT"})`
              : `${BN.transactions.amountLabel} (${selectedAccount?.currency ?? "BDT"})`}
          </Label>
          <div className="relative flex items-center">
            <span className="pointer-events-none absolute left-3.5 text-xl font-bold text-muted-foreground">
              {currencySymbol}
            </span>
            <Input
              id="quick-amount"
              type="text"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="০.০০"
              className="pl-10 text-2xl font-bold h-14"
              required
            />
          </div>
        </div>

        {/* Mobile-friendly large number pad */}
        <div className="grid grid-cols-3 gap-2">
          {KEYPAD_KEYS.map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => handleKeypadPress(key)}
              aria-label={key === "BACK" ? "মুছুন" : key}
              className="flex min-h-[48px] items-center justify-center rounded-lg border border-border bg-muted/40 text-lg font-semibold text-foreground transition-colors active:bg-primary/15 hover:bg-muted cursor-pointer"
            >
              {key === "BACK" ? (
                <Delete className="h-5 w-5" />
              ) : digitStyle === "bn" && key !== "." ? (
                toBanglaDigits(key)
              ) : (
                key
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Accounts & Transfer Details */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="tx-account">
            {mode === "transfer"
              ? BN.transactions.fromAccountLabel
              : BN.transactions.accountLabel}
          </Label>
          <select
            id="tx-account"
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            className="flex min-h-[44px] w-full rounded-lg border border-border bg-card px-3 text-base text-foreground"
          >
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name} ({acc.currency})
              </option>
            ))}
          </select>
        </div>

        {mode === "transfer" ? (
          <div className="space-y-1.5">
            <Label htmlFor="tx-to-account">
              {BN.transactions.toAccountLabel}
            </Label>
            <select
              id="tx-to-account"
              value={toAccountId}
              onChange={(e) => setToAccountId(e.target.value)}
              className="flex min-h-[44px] w-full rounded-lg border border-border bg-card px-3 text-base text-foreground"
            >
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} ({acc.currency})
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="space-y-1.5">
            <Label htmlFor="tx-date">{BN.transactions.dateLabel}</Label>
            <Input
              id="tx-date"
              type="date"
              value={dhakaDate}
              onChange={(e) => setDhakaDate(e.target.value)}
              required
            />
          </div>
        )}
      </div>

      {/* Cross-currency transfer received amount + fee */}
      {mode === "transfer" ? (
        <div className="grid gap-4 sm:grid-cols-3">
          {isCrossCurrencyTransfer ? (
            <div className="space-y-1.5">
              <Label htmlFor="tx-received">
                {BN.transactions.receivedAmountLabel} (
                {selectedToAccount?.currency})
              </Label>
              <Input
                id="tx-received"
                type="text"
                inputMode="decimal"
                value={receivedAmount}
                onChange={(e) => setReceivedAmount(e.target.value)}
                placeholder="০.০০"
                required
              />
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="tx-fee">
              {BN.transactions.feeLabel} ({selectedAccount?.currency ?? "BDT"})
            </Label>
            <Input
              id="tx-fee"
              type="text"
              inputMode="decimal"
              value={fee}
              onChange={(e) => setFee(e.target.value)}
              placeholder="০"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="tx-transfer-date">{BN.transactions.dateLabel}</Label>
            <Input
              id="tx-transfer-date"
              type="date"
              value={dhakaDate}
              onChange={(e) => setDhakaDate(e.target.value)}
              required
            />
          </div>
        </div>
      ) : null}

      {/* Foreign currency exchange rate for single income/expense */}
      {isForeignSingle ? (
        <div className="space-y-1.5">
          <Label htmlFor="tx-rate">{BN.transactions.rateLabel}</Label>
          <Input
            id="tx-rate"
            type="text"
            inputMode="decimal"
            value={exchangeRate}
            onChange={(e) => setExchangeRate(e.target.value)}
            required
          />
        </div>
      ) : null}

      {/* Category Quick Pills + Select (for income & expense) */}
      {mode !== "transfer" ? (
        <div className="space-y-2.5">
          <Label htmlFor="tx-category">{BN.transactions.categoryLabel}</Label>

          {quickCategoryPills.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {quickCategoryPills.map((cat) => {
                const selected = categoryId === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoryId(selected ? "" : cat.id)}
                    className={cn(
                      "inline-flex min-h-[40px] items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors cursor-pointer",
                      selected
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-foreground hover:bg-muted",
                    )}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{
                        backgroundColor: selected ? "#ffffff" : cat.color,
                      }}
                    />
                    <span>{cat.name}</span>
                  </button>
                );
              })}
            </div>
          ) : null}

          <select
            id="tx-category"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="flex min-h-[44px] w-full rounded-lg border border-border bg-card px-3 text-base text-foreground"
          >
            <option value="">{BN.transactions.categoryNone}</option>
            {kindCategories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.parentId ? `↳ ${cat.name}` : cat.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {/* Note & Tags */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="tx-note">{BN.transactions.noteLabel}</Label>
          <Input
            id="tx-note"
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={BN.transactions.notePlaceholder}
          />
        </div>

        {mode !== "transfer" ? (
          <div className="space-y-1.5">
            <Label htmlFor="tx-tags">{BN.transactions.tagsLabel}</Label>
            <Input
              id="tx-tags"
              type="text"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder={BN.transactions.tagsPlaceholder}
            />
          </div>
        ) : null}
      </div>

      {/* Receipt */}
      {mode !== "transfer" ? (
        <div className="space-y-1.5">
          <Label htmlFor="tx-receipt">{BN.transactions.receiptLabel}</Label>
          <div className="flex min-h-[44px] items-center gap-2 rounded-lg border border-dashed border-border bg-card focus-within:ring-2 focus-within:ring-ring">
            <label
              htmlFor="tx-receipt"
              className="flex min-h-[44px] min-w-0 flex-1 cursor-pointer items-center gap-2 px-3 text-sm text-foreground"
            >
              <Camera
                className="h-5 w-5 shrink-0 text-primary"
                aria-hidden="true"
              />
              <span className="truncate">
                {receipt ? receipt.name : BN.transactions.receiptPick}
              </span>
            </label>
            <input
              id="tx-receipt"
              type="file"
              accept={USER_LIMITS.allowedReceiptMimeTypes.join(",")}
              className="sr-only"
              disabled={isPending}
              onChange={handleReceiptChange}
            />
            {receipt ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={isPending}
                aria-label={BN.transactions.receiptRemove}
                onClick={() => setReceipt(null)}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </Button>
            ) : null}
          </div>
          {receiptError ? (
            <p role="alert" className="text-xs text-destructive">
              {receiptError}
            </p>
          ) : null}
        </div>
      ) : null}

      {/* Feedback */}
      {result.status === "error" && result.message ? (
        <div
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive"
        >
          {result.message}
          {canKeepDraft ? (
            <div className="mt-2 space-y-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={keepDraft}
              >
                {BN.drafts.keepButton}
              </Button>
              {receipt ? (
                <p className="text-xs">{BN.drafts.receiptNotKept}</p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {result.status === "success" && result.message ? (
        <div
          role="status"
          className="rounded-lg border border-primary/30 bg-primary/10 px-3.5 py-2.5 text-sm text-foreground"
        >
          {result.message}
        </div>
      ) : null}

      {/* Action Buttons */}
      <div className="flex flex-col gap-2.5 sm:flex-row">
        <Button
          type="button"
          className="flex-1"
          disabled={isPending}
          onClick={() => submitForm(false)}
        >
          {isPending ? BN.app.loading : BN.transactions.saveButton}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="flex-1"
          disabled={isPending}
          onClick={() => submitForm(true)}
        >
          {BN.transactions.saveAndAddAnother}
        </Button>
      </div>
    </div>
  );
}
