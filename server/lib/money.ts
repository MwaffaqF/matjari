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

/** Parses user input into minor units; null if invalid or more decimals than allowed. */
export function parseMoneyInput(input: string, decimals: number): number | null {
  const s = toLatinDigits(input).replace(/[\s,٬،]/g, "").replace(/٫/g, ".");
  const m = /^(\d+)(?:\.(\d+))?$/.exec(s);
  if (!m) return null;
  const frac = m[2] ?? "";
  if (frac.length > decimals) return null;
  const minor = Number(m[1] + frac.padEnd(decimals, "0"));
  return Number.isSafeInteger(minor) ? minor : null;
}
