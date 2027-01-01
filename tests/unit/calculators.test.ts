import { describe, expect, it } from "vitest";
import { calculateZakat, projectSavings } from "@/domain/calculators";
import { toWhatsAppNumber } from "@/domain/phone";
import { isAllowedPushEndpoint } from "@/lib/push";

describe("DPS and FDR", () => {
  const base = {
    initialMinor: 0,
    monthlyMinor: 0,
    annualRateBp: 1000,
    months: 12,
    compoundEveryMonths: 0,
    taxOnProfitBp: 0,
  };

  it("pays simple profit on a one-year FDR and takes tax from profit only", () => {
    expect(
      projectSavings({
        ...base,
        initialMinor: 100_000_00,
        taxOnProfitBp: 1000,
      }),
    ).toEqual({
      depositedMinor: 100_000_00,
      profitMinor: 10_000_00,
      taxMinor: 1_000_00,
      maturityMinor: 109_000_00,
    });
  });

  it("compounds when profit is added during the term", () => {
    // 1,00,000 * 1.025^4
    expect(
      projectSavings({
        ...base,
        initialMinor: 100_000_00,
        compoundEveryMonths: 3,
      }).maturityMinor,
    ).toBe(110_381_29);
  });

  it("gives each DPS deposit profit only for the months it was held", () => {
    // 1000 * 10% / 12 * (12 + 11 + ... + 1)
    expect(projectSavings({ ...base, monthlyMinor: 1000_00 })).toEqual({
      depositedMinor: 12_000_00,
      profitMinor: 650_00,
      taxMinor: 0,
      maturityMinor: 12_650_00,
    });
  });
});

describe("zakat", () => {
  const base = { basis: "silver" as const, pricePerBhoriMinor: 2000_00 };

  it("is 2.5% of net wealth from the nisab upwards", () => {
    expect(
      calculateZakat({ ...base, assetsMinor: 205_000_00, debtsMinor: 100_000_00 }),
    ).toEqual({
      netMinor: 105_000_00,
      nisabMinor: 105_000_00,
      isDue: true,
      zakatMinor: 2_625_00,
    });
  });

  it("is nothing below the nisab or when debts are larger", () => {
    expect(
      calculateZakat({ ...base, assetsMinor: 104_999_99, debtsMinor: 0 })
        .zakatMinor,
    ).toBe(0);
    expect(
      calculateZakat({ ...base, assetsMinor: 100, debtsMinor: 200 }).netMinor,
    ).toBe(0);
  });

  it("uses 7.5 bhori for gold", () => {
    expect(
      calculateZakat({
        basis: "gold",
        pricePerBhoriMinor: 200_000_00,
        assetsMinor: 0,
        debtsMinor: 0,
      }).nisabMinor,
    ).toBe(1_500_000_00);
  });
});

describe("WhatsApp numbers", () => {
  it("accepts the ways a Bangladeshi number is written", () => {
    for (const raw of ["01712345678", "+880 1712-345678", "০১৭১২৩৪৫৬৭৮"]) {
      expect(toWhatsAppNumber(raw)).toBe("8801712345678");
    }
    expect(toWhatsAppNumber(null)).toBeNull();
    expect(toWhatsAppNumber("12345")).toBeNull();
  });
});

describe("push endpoints", () => {
  it("accepts browser push services and nothing else", () => {
    expect(
      isAllowedPushEndpoint("https://fcm.googleapis.com/fcm/send/abc"),
    ).toBe(true);
    expect(isAllowedPushEndpoint("https://web.push.apple.com/abc")).toBe(true);
    for (const bad of [
      "http://fcm.googleapis.com/x",
      "https://fcm.googleapis.com:8443/x",
      "https://fcm.googleapis.com.evil.test/x",
      "https://evilpush.apple.com.test/x",
      "https://169.254.169.254/latest",
      "https://localhost/x",
      "not a url",
    ]) {
      expect(isAllowedPushEndpoint(bad), bad).toBe(false);
    }
  });
});
