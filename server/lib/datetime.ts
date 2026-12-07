/** Short date and time in the user's language, with Latin digits (as money is shown). Damascus time. */
export function formatDateTime(date: Date, locale: "ar" | "en", timeZone = "Asia/Damascus"): string {
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-SY-u-nu-latn" : "en-GB", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(date);
}
