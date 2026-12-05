import { describe, expect, it } from "vitest";
import { BRAND_PRESETS, STOREFRONT_DARK_BG, contrast, deriveBrandPalette } from "@/server/lib/color";

describe("deriveBrandPalette", () => {
  it.each([
    ["#8E1F35", "#FFFFFF"],
    ["#FFF6A0", "#1A1A1A"],
    ["#111111", "#FFFFFF"],
  ])("picks readable text on %s", (hex, on) => {
    expect(deriveBrandPalette(hex).light.onBrand).toBe(on);
  });

  it("every preset and edge colour is readable in both themes", () => {
    for (const hex of [...BRAND_PRESETS.map((p) => p.hex), "#FFFFFF", "#000000", "#777777", "#FFF6A0", "#00FF00"]) {
      const p = deriveBrandPalette(hex);
      expect(contrast(p.light.brand, p.light.onBrand), hex).toBeGreaterThanOrEqual(4.5);
      expect(contrast(p.dark.brand, p.dark.onBrand), hex).toBeGreaterThanOrEqual(4.5);
      expect(contrast(p.dark.brand, STOREFRONT_DARK_BG), hex).toBeGreaterThanOrEqual(3);
    }
  });

  it("falls back to the default brand for invalid input", () => {
    expect(deriveBrandPalette("red").light.brand).toBe("#2B2B2B");
  });
});
