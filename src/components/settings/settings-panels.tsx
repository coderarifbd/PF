"use client";

import { useActionState, useState, useTransition } from "react";
import { Download, LogOut, Trash2, Upload } from "lucide-react";
import {
  changePasswordAction,
  revokeSessionAction,
  scheduleAccountDeletionAction,
  signOutAllDevicesAction,
  updatePreferencesAction,
  updateProfileAction,
} from "@/actions/settings";
import {
  importCsvTransactionsAction,
  restoreBackupAction,
} from "@/actions/backup";
import type { ActionResult } from "@/actions/accounts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  mapCsvRowsToTransactions,
  parseCsvText,
} from "@/domain/csv-import";
import { RATE_SCALE } from "@/domain/money";
import { formatDhakaDate } from "@/domain/timezone";
import { BN } from "@/i18n/bn";

const initialState: ActionResult = { status: "idle" };

export function SettingsPanels({
  user,
  preferences,
  sessions,
  accounts,
}: {
  user: { name: string; email: string };
  preferences: {
    mainCurrency: "BDT" | "USD";
    defaultUsdRateMicros: number;
    digitStyle: "bn" | "en";
    monthStartDay: number;
    theme: "light" | "dark" | "system";
  };
  sessions: Array<{
    id: string;
    ipAddress: string | null;
    userAgent: string | null;
    createdAt: Date;
  }>;
  accounts: Array<{ id: string; name: string; currency: string }>;
}) {
  const [prefState, prefAction, isSavingPref] = useActionState(
    updatePreferencesAction,
    initialState,
  );
  const [profState, profAction, isSavingProf] = useActionState(
    updateProfileAction,
    initialState,
  );
  const [pwdState, pwdAction, isSavingPwd] = useActionState(
    changePasswordAction,
    initialState,
  );
  const [restoreState, restoreAction, isRestoring] = useActionState(
    restoreBackupAction,
    initialState,
  );
  const [deleteState, deleteAction, isDeleting] = useActionState(
    scheduleAccountDeletionAction,
    initialState,
  );

  const [isMutating, startTransition] = useTransition();

  // JSON Backup preview state
  const [backupJsonText, setBackupJsonText] = useState("");
  const [backupPreview, setBackupPreview] = useState<{
    accounts: number;
    categories: number;
    transactions: number;
    loans: number;
  } | null>(null);

  // CSV Import state
  const [csvRows, setCsvRows] = useState<string[][]>([]);
  const [csvAccountId, setCsvAccountId] = useState(accounts[0]?.id ?? "");
  const [dateCol, setDateCol] = useState(0);
  const [amountCol, setAmountCol] = useState(1);
  const [typeCol, setTypeCol] = useState<number | "none">("none");
  const [noteCol, setNoteCol] = useState<number | "none">("none");
  const [csvResult, setCsvResult] = useState<ActionResult | null>(null);

  function handleBackupFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    file.text().then((text) => {
      setBackupJsonText(text);
      try {
        const obj = JSON.parse(text) as {
          accounts?: unknown[];
          categories?: unknown[];
          transactions?: unknown[];
          loans?: unknown[];
        };
        setBackupPreview({
          accounts: Array.isArray(obj.accounts) ? obj.accounts.length : 0,
          categories: Array.isArray(obj.categories) ? obj.categories.length : 0,
          transactions: Array.isArray(obj.transactions)
            ? obj.transactions.length
            : 0,
          loans: Array.isArray(obj.loans) ? obj.loans.length : 0,
        });
      } catch {
        setBackupPreview(null);
      }
    });
  }

  function handleCsvFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    file.text().then((text) => {
      const parsed = parseCsvText(text);
      setCsvRows(parsed);
      setCsvResult(null);
    });
  }

  const csvHeaders = csvRows[0] ?? [];
  const csvDataRows = csvRows.slice(1);
  const mappedPreview =
    csvDataRows.length > 0
      ? mapCsvRowsToTransactions({
          dataRows: csvDataRows,
          dateCol,
          amountCol,
          typeCol: typeCol === "none" ? null : typeCol,
          noteCol: noteCol === "none" ? null : noteCol,
        })
      : null;

  return (
    <div className="space-y-6">
      {/* 1. Preferences */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">অ্যাপ পছন্দসমূহ</CardTitle>
        </CardHeader>
        <CardContent>
          <form action={prefAction} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="pref-currency">মূল মুদ্রা</Label>
                <select
                  id="pref-currency"
                  name="mainCurrency"
                  defaultValue={preferences.mainCurrency}
                  className="flex min-h-[44px] w-full rounded-lg border border-border bg-card px-3 text-sm"
                >
                  <option value="BDT">টাকা (BDT ৳)</option>
                  <option value="USD">ডলার (USD $)</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pref-usd">ডিফল্ট ডলার রেট (১ USD = ? BDT)</Label>
                <Input
                  id="pref-usd"
                  name="usdRate"
                  type="text"
                  inputMode="decimal"
                  defaultValue={(
                    preferences.defaultUsdRateMicros / RATE_SCALE
                  ).toFixed(2)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pref-digit">সংখ্যার ধরন</Label>
                <select
                  id="pref-digit"
                  name="digitStyle"
                  defaultValue={preferences.digitStyle}
                  className="flex min-h-[44px] w-full rounded-lg border border-border bg-card px-3 text-sm"
                >
                  <option value="bn">বাংলা অঙ্ক (১,২৩৪)</option>
                  <option value="en">ইংরেজি অঙ্ক (1,234)</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pref-month-start">মাস শুরুর তারিখ (১–২৮)</Label>
                <Input
                  id="pref-month-start"
                  name="monthStartDay"
                  type="number"
                  min={1}
                  max={28}
                  defaultValue={preferences.monthStartDay}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pref-theme">থিম</Label>
                <select
                  id="pref-theme"
                  name="theme"
                  defaultValue={preferences.theme}
                  className="flex min-h-[44px] w-full rounded-lg border border-border bg-card px-3 text-sm"
                >
                  <option value="system">সিস্টেম অনুযায়ী</option>
                  <option value="light">হালকা থিম</option>
                  <option value="dark">ডার্ক থিম</option>
                </select>
              </div>
            </div>
            {prefState.message ? (
              <p
                className={
                  prefState.status === "error"
                    ? "text-sm text-destructive"
                    : "text-sm text-primary"
                }
              >
                {prefState.message}
              </p>
            ) : null}
            <Button type="submit" disabled={isSavingPref}>
              {isSavingPref ? BN.app.loading : BN.app.save}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* 2. Profile & Password */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">প্রোফাইল</CardTitle>
            <CardDescription>{user.email}</CardDescription>
          </CardHeader>
          <CardContent>
            <form action={profAction} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="prof-name">{BN.auth.nameLabel}</Label>
                <Input
                  id="prof-name"
                  name="name"
                  defaultValue={user.name}
                  required
                />
              </div>
              {profState.message ? (
                <p
                  className={
                    profState.status === "error"
                      ? "text-sm text-destructive"
                      : "text-sm text-primary"
                  }
                >
                  {profState.message}
                </p>
              ) : null}
              <Button type="submit" disabled={isSavingProf}>
                {isSavingProf ? BN.app.loading : BN.app.save}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">পাসওয়ার্ড পরিবর্তন</CardTitle>
          </CardHeader>
          <CardContent>
            <form action={pwdAction} className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="cur-pwd">বর্তমান পাসওয়ার্ড</Label>
                <Input
                  id="cur-pwd"
                  name="currentPassword"
                  type="password"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="new-pwd">নতুন পাসওয়ার্ড</Label>
                <Input
                  id="new-pwd"
                  name="newPassword"
                  type="password"
                  minLength={8}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cfm-pwd">নতুন পাসওয়ার্ড আবার দিন</Label>
                <Input
                  id="cfm-pwd"
                  name="confirmPassword"
                  type="password"
                  minLength={8}
                  required
                />
              </div>
              {pwdState.message ? (
                <p
                  className={
                    pwdState.status === "error"
                      ? "text-sm text-destructive"
                      : "text-sm text-primary"
                  }
                >
                  {pwdState.message}
                </p>
              ) : null}
              <Button type="submit" disabled={isSavingPwd}>
                {isSavingPwd ? BN.app.loading : "পাসওয়ার্ড পরিবর্তন করুন"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* 3. Active Sessions */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
          <div>
            <CardTitle className="text-lg">সক্রিয় ডিভাইস ও সেশন</CardTitle>
            <CardDescription>
              অপরিচিত কোনো ডিভাইস দেখলে সেশন বন্ধ করে দিন।
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isMutating}
            onClick={() =>
              startTransition(async () => {
                try {
                  window.localStorage.clear();
                  window.sessionStorage.clear();
                } catch {
                  // ignore
                }
                await signOutAllDevicesAction();
              })
            }
          >
            <LogOut className="h-4 w-4" />
            <span>সব ডিভাইস থেকে লগআউট</span>
          </Button>
        </CardHeader>
        <CardContent>
          <div className="divide-y divide-border text-sm">
            {sessions.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between gap-3 py-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">
                    {s.userAgent?.slice(0, 70) || "অজানা ব্রাউজার"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    IP: {s.ipAddress || "—"} ·{" "}
                    {formatDhakaDate(s.createdAt, preferences.digitStyle)}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={isMutating}
                  onClick={() =>
                    startTransition(async () => {
                      await revokeSessionAction(s.id);
                    })
                  }
                >
                  বন্ধ করুন
                </Button>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* 4. JSON Backup & Restore */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">সম্পূর্ণ JSON ব্যাকআপ ও রিস্টোর</CardTitle>
          <CardDescription>
            রিস্টোর শুধুমাত্র আপনার নিজের অ্যাকাউন্টেই হবে এবং ফাইলের যেকোনো
            user_id ও রেকর্ড ID উপেক্ষা করে নতুন ID তৈরি করবে।
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Button asChild variant="outline">
            <a href="/api/export/json">
              <Download className="h-4 w-4" />
              <span>সম্পূর্ণ ডেটা ব্যাকআপ ডাউনলোড (JSON)</span>
            </a>
          </Button>

          <form action={restoreAction} className="space-y-3 border-t border-border pt-4">
            <input type="hidden" name="backupJson" value={backupJsonText} />
            <div className="space-y-1.5">
              <Label htmlFor="backup-file">ব্যাকআপ ফাইল রিস্টোর করুন (.json)</Label>
              <Input
                id="backup-file"
                type="file"
                accept="application/json,.json"
                onChange={handleBackupFileChange}
              />
            </div>

            {backupPreview ? (
              <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs">
                প্রিভিউ: <strong>{backupPreview.accounts}</strong> অ্যাকাউন্ট,{" "}
                <strong>{backupPreview.categories}</strong> ক্যাটাগরি,{" "}
                <strong>{backupPreview.transactions}</strong> লেনদেন,{" "}
                <strong>{backupPreview.loans}</strong> ঋণ।
              </div>
            ) : null}

            {restoreState.message ? (
              <p
                className={
                  restoreState.status === "error"
                    ? "text-sm text-destructive"
                    : "text-sm text-primary"
                }
              >
                {restoreState.message}
              </p>
            ) : null}

            <Button
              type="submit"
              disabled={isRestoring || !backupPreview}
            >
              <Upload className="h-4 w-4" />
              <span>
                {isRestoring ? BN.app.loading : "রিস্টোর নিশ্চিত করুন"}
              </span>
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* 5. CSV Import */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">CSV ইমপোর্ট (কলাম ম্যাপিং ও ডুপ্লিকেট চেকসহ)</CardTitle>
          <CardDescription>
            সর্বোচ্চ ২,০০০ সারি। তারিখ (YYYY-MM-DD বা DD/MM/YYYY) এবং বাংলা/ইংরেজি অঙ্ক সাপোর্ট করে।
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="csv-acc">কোন অ্যাকাউন্টে ইমপোর্ট করবেন?</Label>
              <select
                id="csv-acc"
                value={csvAccountId}
                onChange={(e) => setCsvAccountId(e.target.value)}
                className="flex min-h-[44px] w-full rounded-lg border border-border bg-card px-3 text-sm"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.currency})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="csv-file">CSV ফাইল নির্বাচন করুন</Label>
              <Input
                id="csv-file"
                type="file"
                accept=".csv,text/csv"
                onChange={handleCsvFileChange}
              />
            </div>
          </div>

          {csvHeaders.length > 0 ? (
            <div className="space-y-3 rounded-lg border border-border bg-muted/20 p-3">
              <div className="grid gap-3 sm:grid-cols-4">
                <div className="space-y-1">
                  <Label className="text-xs">তারিখ কলাম</Label>
                  <select
                    value={dateCol}
                    onChange={(e) => setDateCol(Number(e.target.value))}
                    className="flex min-h-[40px] w-full rounded-lg border border-border bg-card px-2 text-xs"
                  >
                    {csvHeaders.map((h, i) => (
                      <option key={i} value={i}>
                        {h || `কলাম ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">পরিমাণ কলাম</Label>
                  <select
                    value={amountCol}
                    onChange={(e) => setAmountCol(Number(e.target.value))}
                    className="flex min-h-[40px] w-full rounded-lg border border-border bg-card px-2 text-xs"
                  >
                    {csvHeaders.map((h, i) => (
                      <option key={i} value={i}>
                        {h || `কলাম ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">ধরন কলাম (ঐচ্ছিক)</Label>
                  <select
                    value={typeCol}
                    onChange={(e) =>
                      setTypeCol(
                        e.target.value === "none"
                          ? "none"
                          : Number(e.target.value),
                      )
                    }
                    className="flex min-h-[40px] w-full rounded-lg border border-border bg-card px-2 text-xs"
                  >
                    <option value="none">অঙ্কের চিহ্ন অনুযায়ী (+/-)</option>
                    {csvHeaders.map((h, i) => (
                      <option key={i} value={i}>
                        {h || `কলাম ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">নোট কলাম (ঐচ্ছিক)</Label>
                  <select
                    value={noteCol}
                    onChange={(e) =>
                      setNoteCol(
                        e.target.value === "none"
                          ? "none"
                          : Number(e.target.value),
                      )
                    }
                    className="flex min-h-[40px] w-full rounded-lg border border-border bg-card px-2 text-xs"
                  >
                    <option value="none">নেই</option>
                    {csvHeaders.map((h, i) => (
                      <option key={i} value={i}>
                        {h || `কলাম ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {mappedPreview ? (
                <p className="text-xs text-muted-foreground">
                  বৈধ সারি: <strong>{mappedPreview.valid.length}</strong> · বাদ
                  পড়া অবৈধ সারি:{" "}
                  <strong>{mappedPreview.skippedInvalid}</strong>
                </p>
              ) : null}

              <Button
                type="button"
                size="sm"
                disabled={
                  isMutating ||
                  !csvAccountId ||
                  !mappedPreview ||
                  mappedPreview.valid.length === 0
                }
                onClick={() => {
                  if (!mappedPreview) return;
                  startTransition(async () => {
                    const res = await importCsvTransactionsAction({
                      accountId: csvAccountId,
                      rows: mappedPreview.valid,
                    });
                    setCsvResult(res);
                  });
                }}
              >
                ইমপোর্ট শুরু করুন
              </Button>
            </div>
          ) : null}

          {csvResult?.message ? (
            <p
              className={
                csvResult.status === "error"
                  ? "text-sm text-destructive"
                  : "text-sm text-primary"
              }
            >
              {csvResult.message}
            </p>
          ) : null}
        </CardContent>
      </Card>

      {/* 6. Account Deletion (7-day grace) */}
      <Card className="border-destructive/40">
        <CardHeader>
          <CardTitle className="text-lg text-destructive">
            অ্যাকাউন্ট স্থায়ীভাবে মুছে ফেলুন
          </CardTitle>
          <CardDescription>
            সতর্কতা: অ্যাকাউন্ট মুছার অনুরোধ করলে সব ডিভাইস থেকে লগআউট হয়ে
            যাবে। ৭ দিন পর আপনার সব হিসাব, লেনদেন ও রশিদ স্থায়ীভাবে মুছে যাবে।
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form action={deleteAction} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="del-confirm">
                নিশ্চিত করতে বড় অক্ষরে <strong>DELETE</strong> লিখুন
              </Label>
              <Input
                id="del-confirm"
                name="confirmPhrase"
                placeholder="DELETE"
                required
              />
            </div>
            {deleteState.status === "error" && deleteState.message ? (
              <p role="alert" className="text-sm text-destructive">
                {deleteState.message}
              </p>
            ) : null}
            <Button type="submit" variant="destructive" disabled={isDeleting}>
              <Trash2 className="h-4 w-4" />
              <span>অ্যাকাউন্ট মুছার অনুরোধ করুন</span>
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
