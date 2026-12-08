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

export const STORE_TIME_ZONE = "Asia/Damascus";

/** Offset of `timeZone` from UTC at `date`, in minutes. */
function zoneOffsetMinutes(date: Date, timeZone: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return Math.round((asUtc - date.getTime()) / 60000);
}

/** Reads a datetime-local value ("2026-12-24T09:00") as a time in `timeZone`. Null if malformed. */
export function parseLocalDateTime(value: string, timeZone = STORE_TIME_ZONE): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const naive = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  if (Number.isNaN(naive)) return null;
  // Two passes handle a change of offset (summer time) between the guess and the result.
  let utc = naive - zoneOffsetMinutes(new Date(naive), timeZone) * 60000;
  utc = naive - zoneOffsetMinutes(new Date(utc), timeZone) * 60000;
  return new Date(utc);
}

/** A date as a datetime-local value in `timeZone`. */
export function toLocalInput(date: Date, timeZone = STORE_TIME_ZONE): string {
  const local = new Date(date.getTime() + zoneOffsetMinutes(date, timeZone) * 60000);
  return local.toISOString().slice(0, 16);
}
