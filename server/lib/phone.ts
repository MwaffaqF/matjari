import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";
import { toLatinDigits } from "./digits";

/** Normalizes a phone number to E.164, or null if it is not valid for the country. */
export function normalizePhone(input: string, countryIso: string): string | null {
  let s = toLatinDigits(input).replace(/[\s\-().]/g, "");
  if (s.startsWith("00")) s = `+${s.slice(2)}`;
  if (!/^\+?\d+$/.test(s)) return null;
  const parsed = parsePhoneNumberFromString(s, countryIso.toUpperCase() as CountryCode);
  return parsed?.isValid() ? parsed.number : null;
}

/** Country used to read local phone numbers on login (the only launch country). */
export const DEFAULT_COUNTRY_ISO = "SY";
