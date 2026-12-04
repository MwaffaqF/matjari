import { describe, expect, it } from "vitest";
import { RESERVED_SLUGS, validateSlug } from "@/server/lib/slug";

describe("validateSlug", () => {
  it("lowercases valid slugs", () => expect(validateSlug("Shoes-Ali")).toEqual({ ok: true, slug: "shoes-ali" }));
  it("trims surrounding whitespace", () => expect(validateSlug("  shoes  ")).toEqual({ ok: true, slug: "shoes" }));
  it("rejects inner spaces and non-latin", () => {
    expect(validateSlug("  shoes ali ")).toEqual({ ok: false, reason: "format" });
    expect(validateSlug("متجري")).toEqual({ ok: false, reason: "format" });
  });
  it("rejects bad length", () => {
    expect(validateSlug("ab")).toEqual({ ok: false, reason: "length" });
    expect(validateSlug("a".repeat(41))).toEqual({ ok: false, reason: "length" });
    expect(validateSlug("a".repeat(40)).ok).toBe(true);
  });
  it("rejects bad hyphens", () => {
    expect(validateSlug("-shop")).toEqual({ ok: false, reason: "format" });
    expect(validateSlug("shop-")).toEqual({ ok: false, reason: "format" });
    expect(validateSlug("my--shop")).toEqual({ ok: false, reason: "format" });
  });
  it("rejects reserved", () => {
    expect(validateSlug("Admin")).toEqual({ ok: false, reason: "reserved" });
    for (const r of RESERVED_SLUGS) expect(validateSlug(r)).toEqual({ ok: false, reason: r.length < 3 ? "length" : "reserved" });
  });
});
