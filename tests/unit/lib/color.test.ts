import { describe, expect, it } from "vitest";
import { ACCENT_PRESETS, BRAND_PRESETS, DEFAULT_STORE_ACCENT, STOREFRONT_DARK_BG, contrast, deriveBrandPalette } from "@/server/lib/color";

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
      expect(contrast(p.dark.brand, STOREFRONT_DARK_BG), hex).toBeGreaterThanOrEqual(4.5);
      expect(contrast(p.light.header, p.light.onHeader), hex).toBeGreaterThanOrEqual(4.5);
      expect(contrast(p.dark.header, p.dark.onHeader), hex).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("dark mode: a deep header with light text, never a bright block", () => {
    for (const hex of [...BRAND_PRESETS.map((p) => p.hex), "#FFFFFF", "#FFF6A0", "#00FF00", "#E9B44C"]) {
      const { dark } = deriveBrandPalette(hex);
      expect(dark.onHeader, hex).toBe("#FFFFFF");
      // Dark enough to sit calmly on the dark page (white text at least 9:1).
      expect(contrast(dark.header, "#FFFFFF"), hex).toBeGreaterThanOrEqual(9);
    }
  });

  it("accent colours are readable in both themes and default to gold", () => {
    for (const hex of [...ACCENT_PRESETS.map((p) => p.hex), "#000000", "#FFFFFF"]) {
      const p = deriveBrandPalette("#1E3A5F", hex);
      expect(contrast(p.light.accent, p.light.onAccent), hex).toBeGreaterThanOrEqual(4.5);
      expect(contrast(p.dark.accent, p.dark.onAccent), hex).toBeGreaterThanOrEqual(4.5);
      expect(contrast(p.dark.accent, STOREFRONT_DARK_BG), hex).toBeGreaterThanOrEqual(4.5);
    }
    expect(deriveBrandPalette("#1E3A5F").light.accent).toBe(deriveBrandPalette("#1E3A5F", DEFAULT_STORE_ACCENT).light.accent);
    expect(deriveBrandPalette("#1E3A5F", "nope").light.accent).toBe(deriveBrandPalette("#1E3A5F").light.accent);
  });

  it("page colours are tinted with the store's hue and text stays readable", () => {
    for (const hex of [...BRAND_PRESETS.map((p) => p.hex), "#FFF6A0", "#00FF00"]) {
      const { surfaces, dark, light } = deriveBrandPalette(hex);
      for (const mode of ["light", "dark"] as const) {
        const s = surfaces[mode];
        expect(contrast(s.foreground, s.page), `${hex} ${mode}`).toBeGreaterThanOrEqual(7);
        expect(contrast(s.foreground, s.card), `${hex} ${mode}`).toBeGreaterThanOrEqual(7);
        expect(contrast(s.mutedForeground, s.card), `${hex} ${mode}`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(s.mutedForeground, s.muted), `${hex} ${mode}`).toBeGreaterThanOrEqual(4.5);
      }
      expect(contrast(dark.brand, surfaces.dark.page), hex).toBeGreaterThanOrEqual(4.5);
      expect(contrast(dark.accent, surfaces.dark.card), hex).toBeGreaterThanOrEqual(3);
      expect(contrast(light.brand, surfaces.light.page), hex).toBeGreaterThanOrEqual(3);
    }
    expect(deriveBrandPalette("#2B2B2B").surfaces.dark.page).toBe("#121212"); // grey stays neutral
  });

  it("falls back to the default brand for invalid input", () => {
    expect(deriveBrandPalette("red").light.brand).toBe("#2B2B2B");
  });
});
