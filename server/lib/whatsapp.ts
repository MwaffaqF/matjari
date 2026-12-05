import { toLatinDigits } from "./digits";

/** `https://wa.me/<digits>` for a stored WhatsApp number, or null when it is empty or not a string. */
export function whatsappUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const digits = toLatinDigits(value).replace(/\D/g, "");
  return digits.length > 0 ? `https://wa.me/${digits}` : null;
}
