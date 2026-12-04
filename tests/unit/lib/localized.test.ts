import { describe, expect, it } from "vitest";
import { localized } from "@/server/lib/localized";

describe("localized", () => {
  it("falls back to Arabic when English is empty/null/undefined", () => {
    expect(localized("حذاء", "", "en")).toBe("حذاء");
    expect(localized("حذاء", null, "en")).toBe("حذاء");
    expect(localized("حذاء", undefined, "en")).toBe("حذاء");
  });
  it("uses English when present", () => expect(localized("حذاء", "Shoe", "en")).toBe("Shoe"));
  it("uses Arabic for ar", () => expect(localized("حذاء", "Shoe", "ar")).toBe("حذاء"));
});
