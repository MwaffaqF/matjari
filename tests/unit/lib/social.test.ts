import { describe, expect, it } from "vitest";
import { normalizeMapUrl, normalizeSocialLink } from "@/server/lib/social";

describe("normalizeSocialLink", () => {
  it.each([
    ["instagram", "@shoes.ali", "https://instagram.com/shoes.ali"],
    ["instagram", "https://www.instagram.com/shoes.ali/?hl=ar", "https://instagram.com/shoes.ali"],
    ["facebook", "facebook.com/ShoesAli", "https://facebook.com/ShoesAli"],
    ["tiktok", "shoesali", "https://tiktok.com/@shoesali"],
    ["snapchat", "https://www.snapchat.com/add/shoesali", "https://snapchat.com/add/shoesali"],
    ["x", "https://twitter.com/shoesali", "https://x.com/shoesali"],
    ["website", "https://shoesali.com", "https://shoesali.com/"],
    ["website", "shoesali.com", "https://shoesali.com/"],
  ] as const)("%s %s", (n, input, out) => expect(normalizeSocialLink(n, input)).toBe(out));

  it.each([
    ["instagram", "https://evil.com/x"],
    ["instagram", "not a handle!"],
    ["website", "javascript:alert(1)"],
    ["website", "http://127.0.0.1"],
    ["website", "http://localhost:3000"],
    ["website", "https://user:pw@example.com"],
  ] as const)("rejects %s %s", (n, input) => expect(normalizeSocialLink(n, input)).toBeNull());
});

describe("normalizeMapUrl", () => {
  it("accepts Google Maps and OpenStreetMap https links only", () => {
    expect(normalizeMapUrl("https://maps.app.goo.gl/abc")).toBe("https://maps.app.goo.gl/abc");
    expect(normalizeMapUrl("https://www.google.com/maps/place/x")).toBe("https://www.google.com/maps/place/x");
    expect(normalizeMapUrl("https://evil.com/maps")).toBeNull();
    expect(normalizeMapUrl("http://maps.google.com")).toBeNull();
  });
});
