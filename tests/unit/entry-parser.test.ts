import { describe, expect, it } from "vitest";
import { parseEntryText, type ParseContext } from "@/domain/entry-parser";
import { toWhatsAppNumber } from "@/domain/phone";

const acc = (id: string, name: string, type: string, currency = "BDT") => ({
  id, name, type, currency,
});
const cat = (
  id: string, name: string, kind: "income" | "expense", parentId: string | null = null,
) => ({ id, name, kind, parentId });

const ctx: ParseContext = {
  today: "2027-01-02",
  accounts: [
    acc("cash", "হাতের নগদ", "cash"),
    acc("bkash", "বিকাশ", "bkash"),
    acc("nagad", "নগদ", "nagad"),
    acc("bank", "ব্র্যাক ব্যাংক", "bank"),
  ],
  categories: [
    cat("food", "বাজার ও খাবার", "expense"),
    cat("home", "বাসা ও বিল", "expense"),
    cat("power", "বিদ্যুৎ", "expense", "home"),
    cat("mobile", "মোবাইল ও ইন্টারনেট", "expense"),
    cat("travel", "যাতায়াত", "expense"),
    cat("salary", "বেতন", "income"),
  ],
};
const parse = (text: string) => {
  const res = parseEntryText(text, ctx);
  if (!res.ok) throw new Error(res.reason);
  return res.entry;
};

describe("one-line entries", () => {
  it.each([
    ["বাজার ৫০০ বিকাশ", { mode: "expense", amount: "500.00", accountId: "bkash", categoryId: "food", note: "বাজার" }],
    ["bazar 500 bkash", { amount: "500.00", accountId: "bkash", categoryId: "food" }],
    ["গতকাল রিকশা ভাড়া ৪০ টাকা", { amount: "40.00", categoryId: "travel", dhakaDate: "2027-01-01", accountId: null }],
    ["২ কেজি চাল ১৫০", { amount: "150.00", categoryId: "food" }],
    ["বেতন ৫০ হাজার ব্র্যাক ব্যাংক", { mode: "income", amount: "50000.00", accountId: "bank", categoryId: "salary" }],
    ["বুয়ার বেতন দিলাম ৩০০০", { mode: "expense", amount: "3000.00" }],
    ["কারেন্ট বিল 1,250.50", { amount: "1250.50", categoryId: "power" }],
    ["ইন্টারনেট বিল ১০০০", { categoryId: "mobile" }],
    ["বাজার ৫০০ হাতের নগদ", { accountId: "cash", note: "বাজার" }],
  ])("%s", (text, expected) => {
    expect(parse(text)).toMatchObject(expected);
  });

  it("does not guess when নগদ could be cash or Nagad", () => {
    expect(parse("চা ২০ নগদ").accountId).toBeNull();
  });

  it("rejects text without an amount, and phone numbers", () => {
    expect(parseEntryText("বাজার", ctx)).toEqual({ ok: false, reason: "NO_AMOUNT" });
    expect(parseEntryText("রফিক 01712345678", ctx)).toEqual({ ok: false, reason: "NO_AMOUNT" });
  });
});

describe("SMS", () => {
  it("bKash money received", () => {
    expect(
      parse("You have received Tk 1,500.00 from 01712345678. Ref 1. Fee Tk 0.00. Balance Tk 9,234.56. TrxID CAB1D2E3F4 at 01/01/2027 12:30"),
    ).toMatchObject({ mode: "income", amount: "1500.00", accountId: "bkash", dhakaDate: "2027-01-01", trxId: "CAB1D2E3F4" });
  });
  it("bKash cash out is a transfer to cash with its fee", () => {
    expect(
      parse("Cash Out Tk 1,000.00 to 01712345678 successful. Fee Tk 18.50. Balance Tk 200.00. TrxID CAB1D2E3F5 at 02/01/2027 09:10"),
    ).toMatchObject({ mode: "transfer", amount: "1000.00", fee: "18.50", accountId: "bkash", toAccountId: "cash" });
  });
  it("cash in goes from cash to the wallet", () => {
    expect(
      parse("Cash In Tk 500.00 from 01712345678 successful. Fee Tk 0.00. Balance Tk 700.00. TrxID CAB1D2E3F6 at 02/01/2027 09:10"),
    ).toMatchObject({ mode: "transfer", fee: "", accountId: "cash", toAccountId: "bkash" });
  });
  it("send money includes the fee in the expense", () => {
    const e = parse("Send Money Tk 500.00 to 01712345678 successful. Ref rent. Fee Tk 5.00. Balance Tk 95.00. TrxID CAB1D2E3F7 at 02/01/2027 09:10");
    expect(e).toMatchObject({ mode: "expense", amount: "505.00" });
    expect(e.note).toContain("01712345678");
  });
  it("Nagad multi-line", () => {
    expect(
      parse("Money Received.\nAmount: Tk 250.00\nSender: 01812345678\nRef: N/A\nTxnID: 72ABCDEF\nBalance: Tk 1,250.00\n01/01/2027 18:05"),
    ).toMatchObject({ mode: "income", amount: "250.00", accountId: "nagad", trxId: "72ABCDEF" });
  });
  it("bank debit and credit", () => {
    expect(parse("Your A/C ***1234 is debited by BDT 2,000.00 on 01-01-2027. Balance BDT 8,000.00")).toMatchObject({ mode: "expense", amount: "2000.00", accountId: "bank", trxId: null });
    expect(parse("Your A/C ***1234 is credited with BDT 900.00 on 01-01-27. Avl Bal: BDT 8,900.00")).toMatchObject({ mode: "income", amount: "900.00", dhakaDate: "2027-01-01" });
  });
  it("never uses a future or impossible date", () => {
    expect(parse("Payment Tk 10.00 to SHOP successful. TrxID CAB1D2E3F8 at 31/02/2026 10:00").dhakaDate).toBe("2027-01-02");
    expect(parse("Payment Tk 10.00 to SHOP successful. TrxID CAB1D2E3F8 at 05/01/2027 10:00").dhakaDate).toBe("2027-01-02");
  });
  it("refuses OTP and PIN texts", () => {
    expect(parseEntryText("Your bKash OTP is 123456. Payment Tk 500", ctx)).toEqual({ ok: false, reason: "SECRET" });
  });
});

it("formats WhatsApp numbers", () => {
  expect(toWhatsAppNumber("01712-345678")).toBe("8801712345678");
  expect(toWhatsAppNumber("+880 1712 345678")).toBe("8801712345678");
  expect(toWhatsAppNumber("০১৭১২৩৪৫৬৭৮")).toBe("8801712345678");
  expect(toWhatsAppNumber("12345")).toBeNull();
  expect(toWhatsAppNumber(null)).toBeNull();
});
