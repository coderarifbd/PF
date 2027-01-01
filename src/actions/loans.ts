"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  createLoan,
  createPerson,
  deleteLoan,
  deletePerson,
  recordLoanRepayment,
  updateLoan,
  updatePerson,
} from "@/dal/loans";
import { formatMoney, parseMoneyInputToMinor } from "@/domain/format";
import { getDhakaDateString } from "@/domain/timezone";
import { BN } from "@/i18n/bn";
import type { ActionResult } from "./accounts";

const createPersonSchema = z.object({
  name: z.string().trim().min(1, "ব্যক্তির নাম লিখুন।").max(80),
  phone: z.string().trim().max(30).optional(),
  note: z.string().trim().max(200).optional(),
});

const createLoanSchema = z.object({
  personId: z.string().uuid("ব্যক্তি নির্বাচন করুন।"),
  direction: z.enum(["receivable", "payable"]),
  currency: z.enum(["BDT", "USD"]),
  amountRaw: z.string().min(1, "টাকার পরিমাণ লিখুন।"),
  isOpeningDue: z.boolean(),
  accountId: z.string().uuid().optional().or(z.literal("")),
  dhakaDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .default(getDhakaDateString()),
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .or(z.literal("")),
  note: z.string().trim().max(250).optional(),
});

const repaymentSchema = z.object({
  loanId: z.string().uuid(),
  personId: z.string().uuid(),
  accountId: z.string().uuid("অ্যাকাউন্ট নির্বাচন করুন।"),
  principalRaw: z.string().min(1, "পরিশোধের পরিমাণ লিখুন।"),
  interestRaw: z.string().optional().or(z.literal("")),
  dhakaDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .default(getDhakaDateString()),
  note: z.string().trim().max(250).optional(),
});

export async function createPersonAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = createPersonSchema.safeParse({
    name: formData.get("name"),
    phone: formData.get("phone") || undefined,
    note: formData.get("note") || undefined,
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? BN.auth.genericError,
    };
  }

  try {
    await createPerson(parsed.data);
    revalidatePath("/loans");
    return { status: "success", message: BN.loans.savedPerson };
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }
}

export async function createLoanAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const isOpeningDue = formData.get("isOpeningDue") === "on";
  const parsed = createLoanSchema.safeParse({
    personId: formData.get("personId"),
    direction: formData.get("direction") || "receivable",
    currency: formData.get("currency") || "BDT",
    amountRaw: formData.get("amount"),
    isOpeningDue,
    accountId: isOpeningDue ? "" : formData.get("accountId") || "",
    dhakaDate: formData.get("dhakaDate") || getDhakaDateString(),
    dueDate: formData.get("dueDate") || "",
    note: formData.get("note") || undefined,
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? BN.auth.genericError,
    };
  }

  const principalMinor = parseMoneyInputToMinor(parsed.data.amountRaw);
  if (principalMinor === null || principalMinor <= 0) {
    return { status: "error", message: "শূন্যের বেশি সঠিক পরিমাণ লিখুন।" };
  }

  try {
    const res = await createLoan({
      personId: parsed.data.personId,
      direction: parsed.data.direction,
      currency: parsed.data.currency,
      principalMinor,
      isOpeningDue: parsed.data.isOpeningDue,
      accountId: parsed.data.accountId || null,
      dhakaDate: parsed.data.dhakaDate,
      dueDate: parsed.data.dueDate || null,
      note: parsed.data.note,
    });

    if (!res.ok) {
      if (res.reason === "CURRENCY_MISMATCH") {
        return { status: "error", message: BN.loans.currencyMismatch };
      }
      if (res.reason === "PERSON_NOT_FOUND") {
        return { status: "error", message: BN.loans.personNotFound };
      }
      return { status: "error", message: BN.accounts.notFound };
    }

    revalidatePath("/loans");
    revalidatePath(`/loans/${parsed.data.personId}`);
    revalidatePath("/accounts");
    revalidatePath("/transactions");
    revalidatePath("/dashboard");
    return { status: "success", message: BN.loans.savedLoan };
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }
}

export async function recordRepaymentAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = repaymentSchema.safeParse({
    loanId: formData.get("loanId"),
    personId: formData.get("personId"),
    accountId: formData.get("accountId"),
    principalRaw: formData.get("principal"),
    interestRaw: formData.get("interest") || "",
    dhakaDate: formData.get("dhakaDate") || getDhakaDateString(),
    note: formData.get("note") || undefined,
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? BN.auth.genericError,
    };
  }

  const principalRepaymentMinor = parseMoneyInputToMinor(
    parsed.data.principalRaw,
  );
  if (principalRepaymentMinor === null || principalRepaymentMinor <= 0) {
    return { status: "error", message: "শূন্যের বেশি সঠিক পরিমাণ লিখুন।" };
  }

  const interestMinor = parsed.data.interestRaw
    ? parseMoneyInputToMinor(parsed.data.interestRaw)
    : 0;
  if (interestMinor === null || interestMinor < 0) {
    return { status: "error", message: "সুদের পরিমাণ সঠিক নয়।" };
  }

  try {
    const res = await recordLoanRepayment({
      loanId: parsed.data.loanId,
      accountId: parsed.data.accountId,
      principalRepaymentMinor,
      interestMinor,
      dhakaDate: parsed.data.dhakaDate,
      note: parsed.data.note,
    });

    if (!res.ok) {
      if (res.reason === "OVERPAYMENT") {
        const remFormatted = formatMoney(res.remainingBeforeMinor ?? 0, {
          currency: res.currency ?? "BDT",
          digitStyle: "bn",
        });
        return {
          status: "error",
          message: BN.loans.overpaymentBlocked(remFormatted),
        };
      }
      if (res.reason === "CURRENCY_MISMATCH") {
        return { status: "error", message: BN.loans.currencyMismatch };
      }
      return { status: "error", message: BN.loans.loanNotFound };
    }

    revalidatePath("/loans");
    revalidatePath(`/loans/${parsed.data.personId}`);
    revalidatePath("/accounts");
    revalidatePath("/transactions");
    revalidatePath("/dashboard");
    return { status: "success", message: BN.loans.savedRepayment };
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }
}

function revalidateLoanPaths(personId: string) {
  revalidatePath("/loans");
  revalidatePath(`/loans/${personId}`);
  revalidatePath("/accounts");
  revalidatePath("/transactions");
  revalidatePath("/transactions/trash");
  revalidatePath("/dashboard");
}

export async function updatePersonAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = createPersonSchema
    .extend({ personId: z.string().uuid() })
    .safeParse({
      personId: formData.get("personId"),
      name: formData.get("name"),
      phone: formData.get("phone") || undefined,
      note: formData.get("note") || undefined,
    });
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? BN.auth.genericError,
    };
  }

  try {
    const { personId, ...input } = parsed.data;
    const res = await updatePerson(personId, input);
    if (!res.ok) return { status: "error", message: BN.loans.personNotFound };
    revalidateLoanPaths(personId);
    return { status: "success", message: BN.loans.updated };
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }
}

export async function deletePersonAction(
  personId: string,
): Promise<ActionResult> {
  const id = z.string().uuid().safeParse(personId);
  if (!id.success) return { status: "error", message: BN.loans.personNotFound };

  try {
    const res = await deletePerson(id.data);
    if (!res.ok) {
      return {
        status: "error",
        message:
          res.reason === "IN_USE"
            ? BN.loans.personInUse
            : BN.loans.personNotFound,
      };
    }
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }

  // The person's page no longer exists, so leave it from the server.
  revalidatePath("/loans");
  redirect("/loans");
}

const updateLoanSchema = createLoanSchema
  .pick({ amountRaw: true, dueDate: true, note: true })
  .extend({ loanId: z.string().uuid() });

export async function updateLoanAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = updateLoanSchema.safeParse({
    loanId: formData.get("loanId"),
    amountRaw: formData.get("amount"),
    dueDate: formData.get("dueDate") || "",
    note: formData.get("note") || undefined,
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? BN.auth.genericError,
    };
  }

  const principalMinor = parseMoneyInputToMinor(parsed.data.amountRaw);
  if (principalMinor === null || principalMinor <= 0) {
    return { status: "error", message: "শূন্যের বেশি সঠিক পরিমাণ লিখুন।" };
  }

  try {
    const res = await updateLoan({
      loanId: parsed.data.loanId,
      principalMinor,
      dueDate: parsed.data.dueDate || null,
      note: parsed.data.note,
    });
    if (!res.ok) {
      if (res.reason === "BELOW_REPAID") {
        const repaid = formatMoney(res.repaidMinor, {
          currency: res.currency,
          digitStyle: "bn",
        });
        return {
          status: "error",
          message: BN.loans.principalBelowRepaid(repaid),
        };
      }
      return { status: "error", message: BN.loans.loanNotFound };
    }
    revalidateLoanPaths(res.personId);
    return { status: "success", message: BN.loans.updated };
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }
}

export async function deleteLoanAction(loanId: string): Promise<ActionResult> {
  const id = z.string().uuid().safeParse(loanId);
  if (!id.success) return { status: "error", message: BN.loans.loanNotFound };

  try {
    const res = await deleteLoan(id.data);
    if (!res.ok) return { status: "error", message: BN.loans.loanNotFound };
    revalidateLoanPaths(res.personId);
    return { status: "success" };
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }
}
