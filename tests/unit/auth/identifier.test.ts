import { describe, expect, it } from "vitest";
import { parseIdentifier } from "@/server/auth/identifier";

describe("parseIdentifier", () => {
  it("lowercases and trims emails", () => {
    expect(parseIdentifier("  Ali@Example.COM ", "SY")).toEqual({ kind: "email", email: "ali@example.com" });
  });

  it.each(["0944 123 456", "+963944123456", "00963944123456", "٠٩٤٤١٢٣٤٥٦"])("normalizes phone %s", (v) => {
    expect(parseIdentifier(v, "SY")).toEqual({ kind: "phone", phone: "+963944123456" });
  });

  it.each(["", "   ", "abc", "123", "a@", "@x.com", "a b@x.com"])("rejects %j", (v) => {
    expect(parseIdentifier(v, "SY")).toBeNull();
  });
});
