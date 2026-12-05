/** Colour helpers for store branding: WCAG contrast and a contrast-safe brand palette. */

export const BRAND_PRESETS = [
  { key: "pomegranate", hex: "#8E1F35" },
  { key: "navy", hex: "#1E3A5F" },
  { key: "olive", hex: "#4F6B2C" },
  { key: "teal", hex: "#0F5C55" },
  { key: "plum", hex: "#5B2A86" },
  { key: "terracotta", hex: "#B4532A" },
  { key: "charcoal", hex: "#2B2B2B" },
  { key: "rose", hex: "#A8325E" },
] as const;

export const DEFAULT_STORE_BRAND = "#2B2B2B";
/** Neutral dark background of the storefront in dark mode. */
export const STOREFRONT_DARK_BG = "#141414";
const LIGHT_TEXT = "#FFFFFF";
const DARK_TEXT = "#1A1A1A";

export const HEX_COLOR = /^#[0-9A-Fa-f]{6}$/;

type Rgb = [number, number, number];

function hexToRgb(hex: string): Rgb {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two #RRGGBB colours (1–21). */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function rgbToHsl([r, g, b]: Rgb): Rgb {
  const [rr, gg, bb] = [r / 255, g / 255, b / 255];
  const max = Math.max(rr, gg, bb);
  const min = Math.min(rr, gg, bb);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === rr ? (gg - bb) / d + (gg < bb ? 6 : 0) : max === gg ? (bb - rr) / d + 2 : (rr - gg) / d + 4;
  return [h / 6, s, l];
}

function hslToRgb([h, s, l]: Rgb): Rgb {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const hue = (p: number, q: number, t: number) => {
    const tt = t < 0 ? t + 1 : t > 1 ? t - 1 : t;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [hue(p, q, h + 1 / 3) * 255, hue(p, q, h) * 255, hue(p, q, h - 1 / 3) * 255];
}

function shiftLightness(hex: string, delta: number): string {
  const [h, s, l] = rgbToHsl(hexToRgb(hex));
  return rgbToHex(hslToRgb([h, s, Math.min(1, Math.max(0, l + delta))]));
}

function bestText(brand: string): string {
  return contrast(brand, LIGHT_TEXT) >= contrast(brand, DARK_TEXT) ? LIGHT_TEXT : DARK_TEXT;
}

export type BrandPalette = {
  light: { brand: string; onBrand: string };
  dark: { brand: string; onBrand: string };
};

/**
 * Brand colour plus readable text colour for light and dark mode. Text on the brand reaches 4.5:1;
 * if neither white nor near-black does, the brand is darkened (light mode) in 4% lightness steps.
 * In dark mode the brand is lightened until it reaches 3:1 against the dark background, then text
 * is chosen (and the brand nudged further if needed) for 4.5:1.
 */
export function deriveBrandPalette(input: string): BrandPalette {
  const base = HEX_COLOR.test(input) ? input.toUpperCase() : DEFAULT_STORE_BRAND;

  let light = base;
  for (let i = 0; i < 25 && contrast(light, bestText(light)) < 4.5; i++) light = shiftLightness(light, -0.04);

  let dark = base;
  for (let i = 0; i < 25 && contrast(dark, STOREFRONT_DARK_BG) < 3; i++) dark = shiftLightness(dark, 0.04);
  for (let i = 0; i < 25 && contrast(dark, bestText(dark)) < 4.5; i++) dark = shiftLightness(dark, 0.04);

  return { light: { brand: light, onBrand: bestText(light) }, dark: { brand: dark, onBrand: bestText(dark) } };
}
