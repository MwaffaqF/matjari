import { describe, expect, it } from "vitest";
import { formatMoney, parseMoneyInput } from "@/server/lib/money";

const SYP = { decimals: 0, symbolAr: "ل.س", symbolEn: "SYP", symbolPosition: "after" as const };
const USD = { decimals: 2, symbolAr: "$", symbolEn: "$", symbolPosition: "before" as const };

describe("formatMoney", () => {
  it("places symbol after with a plain space", () => {
    expect(formatMoney(150000, SYP, "ar")).toBe("150,000 ل.س");
    expect(formatMoney(150000, SYP, "en")).toBe("150,000 SYP");
  });
  it("places symbol before with no space", () => {
    expect(formatMoney(1999, USD, "en")).toBe("$19.99");
    expect(formatMoney(1999, USD, "ar")).toBe("$19.99");
  });
  it("handles zero and negatives", () => {
    expect(formatMoney(0, USD, "en")).toBe("$0.00");
    expect(formatMoney(-1999, USD, "en")).toBe("-$19.99");
  });
});

describe("parseMoneyInput", () => {
  it("parses grouped decimals", () => expect(parseMoneyInput("1,500.5", 2)).toBe(150050));
  it("parses Arabic-Indic digits", () => expect(parseMoneyInput("١٥٠٠", 0)).toBe(1500));
  it("parses Persian digits", () => expect(parseMoneyInput("۱۵۰۰", 0)).toBe(1500));
  it("rejects too many decimals", () => {
    expect(parseMoneyInput("10.123", 2)).toBeNull();
    expect(parseMoneyInput("10.5", 0)).toBeNull();
  });
  it("rejects garbage", () => {
    expect(parseMoneyInput("abc", 2)).toBeNull();
    expect(parseMoneyInput("", 2)).toBeNull();
    expect(parseMoneyInput("-5", 2)).toBeNull();
  });
  it("accepts commas only as thousands separators in groups of three", () => {
    expect(parseMoneyInput("1,500", 2)).toBe(150000);
    expect(parseMoneyInput("12,345.67", 2)).toBe(1234567);
    expect(parseMoneyInput("12,345,678.5", 2)).toBe(1234567850);
    expect(parseMoneyInput("١٬٥٠٠", 0)).toBe(1500);
    expect(parseMoneyInput("1،500", 0)).toBe(1500);
  });
  it("rejects a comma used as a decimal mark or in bad groups", () => {
    expect(parseMoneyInput("1,5", 2)).toBeNull();
    expect(parseMoneyInput("1,00", 2)).toBeNull();
    expect(parseMoneyInput("1,5000", 2)).toBeNull();
    expect(parseMoneyInput(",500", 2)).toBeNull();
    expect(parseMoneyInput("1,500,", 2)).toBeNull();
    expect(parseMoneyInput("1500,000", 0)).toBeNull();
    expect(parseMoneyInput("1.500,5", 2)).toBeNull();
  });
  it("strips bidi marks and surrounding whitespace", () => {
    expect(parseMoneyInput("\u200F1500\u200F", 0)).toBe(1500);
    expect(parseMoneyInput("\u200E1,500\u061C", 0)).toBe(1500);
    expect(parseMoneyInput("  1500 ", 0)).toBe(1500);
  });
  it("still rejects a bare leading or trailing decimal point", () => {
    expect(parseMoneyInput(".5", 2)).toBeNull();
    expect(parseMoneyInput("5.", 2)).toBeNull();
  });
});
