import { describe, expect, it } from "vitest";
import {
  formatMoney,
  groupBangladeshiInteger,
  parseMoneyInputToMinor,
  toBanglaDigits,
  toEnglishDigits,
} from "@/domain/format";

describe("Bangla & English digit conversion", () => {
  it("converts English digits to Bangla digits", () => {
    expect(toBanglaDigits("0123456789")).toBe("০১২৩৪৫৬৭৮৯");
    expect(toBanglaDigits("৳1,25,000.00")).toBe("৳১,২৫,০০০.০০");
  });

  it("converts Bangla digits to English digits", () => {
    expect(toEnglishDigits("০১২৩৪৫৬৭৮৯")).toBe("0123456789");
    expect(toEnglishDigits("৳১,২৫,০০০.৫০")).toBe("৳1,25,000.50");
  });
});

describe("Bangladeshi number grouping & money formatting", () => {
  it("groups integers in Bangladeshi 3-2-2 format", () => {
    expect(groupBangladeshiInteger("0")).toBe("0");
    expect(groupBangladeshiInteger("999")).toBe("999");
    expect(groupBangladeshiInteger("1000")).toBe("1,000");
    expect(groupBangladeshiInteger("125000")).toBe("1,25,000");
    expect(groupBangladeshiInteger("12345678")).toBe("1,23,45,678");
  });

  it("formats BDT minor units in Bangla and English digits", () => {
    expect(formatMoney(12_500_000, { currency: "BDT", digitStyle: "bn" })).toBe(
      "৳১,২৫,০০০.০০",
    );
    expect(formatMoney(12_500_000, { currency: "BDT", digitStyle: "en" })).toBe(
      "৳1,25,000.00",
    );
    expect(formatMoney(-5025, { currency: "BDT", digitStyle: "bn" })).toBe(
      "-৳৫০.২৫",
    );
    expect(
      formatMoney(50000, {
        currency: "BDT",
        digitStyle: "bn",
        showPlusSign: true,
      }),
    ).toBe("+৳৫০০.০০");
    expect(formatMoney(0, { currency: "BDT", digitStyle: "bn" })).toBe(
      "৳০.০০",
    );
  });

  it("formats USD with international grouping and supports masking", () => {
    expect(formatMoney(125_050, { currency: "USD", digitStyle: "en" })).toBe(
      "$1,250.50",
    );
    expect(formatMoney(125_050, { currency: "USD", digitStyle: "bn" })).toBe(
      "$১,২৫০.৫০",
    );
    expect(formatMoney(12_500_000, { currency: "BDT", masked: true })).toBe(
      "৳••••••",
    );
  });
});

describe("parseMoneyInputToMinor", () => {
  it("accepts English, Bangla, and mixed digit inputs without float drift", () => {
    expect(parseMoneyInputToMinor("125000")).toBe(12_500_000);
    expect(parseMoneyInputToMinor("১,২৫,০০০.০০")).toBe(12_500_000);
    expect(parseMoneyInputToMinor("৳১,২৫০.৫")).toBe(125_050);
    expect(parseMoneyInputToMinor("19.99")).toBe(1_999);
    expect(parseMoneyInputToMinor("০.০৫")).toBe(5);
    expect(parseMoneyInputToMinor("-৫০.২৫")).toBe(-5_025);
    expect(parseMoneyInputToMinor("1২3.৪5")).toBe(12_345);
  });

  it("rejects invalid inputs and more than 2 decimal places", () => {
    expect(parseMoneyInputToMinor("")).toBeNull();
    expect(parseMoneyInputToMinor("abc")).toBeNull();
    expect(parseMoneyInputToMinor("12.345")).toBeNull();
    expect(parseMoneyInputToMinor("12.3.4")).toBeNull();
  });
});
