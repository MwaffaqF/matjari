import { describe, expect, it } from "vitest";
import { normalizePhone } from "@/server/lib/phone";

describe("normalizePhone", () => {
  it.each(["0944 123 456", "944123456", "+963 944 123 456", "00963944123456", "٠٩٤٤١٢٣٤٥٦", "۰۹۴۴۱۲۳۴۵۶"])(
    "normalizes %s",
    (v) => expect(normalizePhone(v, "SY")).toBe("+963944123456"),
  );
  it("rejects invalid", () => {
    expect(normalizePhone("123", "SY")).toBeNull();
    expect(normalizePhone("", "SY")).toBeNull();
    expect(normalizePhone("abc", "SY")).toBeNull();
  });
});
