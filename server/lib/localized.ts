/** Returns the English text for "en" when present, otherwise falls back to Arabic. */
export function localized(ar: string, en: string | null | undefined, locale: "ar" | "en"): string {
  return locale === "en" && en ? en : ar;
}
