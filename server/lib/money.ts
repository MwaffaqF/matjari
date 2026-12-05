import { toLatinDigits } from "./digits";

export type MoneyCurrency = {
  decimals: number;
  symbolAr: string;
  symbolEn: string;
  symbolPosition: "before" | "after";
};

export function formatMoney(minor: number, currency: MoneyCurrency, locale: "ar" | "en"): string {
  const negative = minor < 0;
  const amount = new Intl.NumberFormat("en-US", {
    numberingSystem: "latn",
    minimumFractionDigits: currency.decimals,
    maximumFractionDigits: currency.decimals,
    useGrouping: true,
  }).format(Math.abs(minor) / 10 ** currency.decimals);
  const symbol = locale === "ar" ? currency.symbolAr : currency.symbolEn;
  const body = currency.symbolPosition === "before" ? `${symbol}${amount}` : `${amount} ${symbol}`;
  return negative ? `-${body}` : body;
}

const BIDI_MARKS = /[\u200E\u200F\u061C]/g;
// Integer part: plain digits, or comma-grouped digits with groups of exactly three after the first.
const AMOUNT = /^(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d+))?$/;

/**
 * Parses user input into minor units; null if invalid or more decimals than allowed.
 * A comma (`,` `،` `٬`) is only accepted as a thousands separator ("1,500"); "1,5" is null rather
 * than silently 100x. Bidi marks and surrounding whitespace are ignored.
 */
export function parseMoneyInput(input: string, decimals: number): number | null {
  const s = toLatinDigits(input).replace(BIDI_MARKS, "").trim().replace(/[٬،]/g, ",").replace(/٫/g, ".");
  const m = AMOUNT.exec(s);
  if (!m) return null;
  const frac = m[2] ?? "";
  if (frac.length > decimals) return null;
  const minor = Number(m[1].replace(/,/g, "") + frac.padEnd(decimals, "0"));
  return Number.isSafeInteger(minor) ? minor : null;
}
