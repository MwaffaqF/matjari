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

export const ACCENT_PRESETS = [
  { key: "gold", hex: "#E9B44C" },
  { key: "coral", hex: "#F0785A" },
  { key: "mint", hex: "#3FB68B" },
  { key: "sky", hex: "#3E9BDB" },
  { key: "lavender", hex: "#9B7BD8" },
  { key: "pink", hex: "#E56B9F" },
  { key: "lime", hex: "#9BC53D" },
  { key: "sand", hex: "#C9A37A" },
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

/** Same hue, with saturation capped and lightness set (0–1). */
function tone(hex: string, lightness: number, maxSaturation: number): string {
  const [h, s] = rgbToHsl(hexToRgb(hex));
  return rgbToHex(hslToRgb([h, Math.min(s, maxSaturation), lightness]));
}

/** Darkens (light mode) until its best text reaches 4.5:1. */
function readableOnLight(hex: string): string {
  let c = hex;
  for (let i = 0; i < 25 && contrast(c, bestText(c)) < 4.5; i++) c = shiftLightness(c, -0.04);
  return c;
}

/** Lightens a soft tint until it stands out on the dark page (4.5:1) and dark text reads on it. */
function readableOnDark(hex: string): string {
  let c = hex;
  for (let i = 0; i < 25 && (contrast(c, STOREFRONT_DARK_BG) < 4.5 || contrast(c, bestText(c)) < 4.5); i++) c = shiftLightness(c, 0.03);
  return c;
}

/** Default store accent: the Matjari offer gold. */
export const DEFAULT_STORE_ACCENT = "#E9B44C";

type Swatch = {
  /** Buttons and other filled actions. */
  brand: string;
  onBrand: string;
  /** The header band. */
  header: string;
  onHeader: string;
  /** Badges, cart count, selected chips, offer banners. */
  accent: string;
  onAccent: string;
};

/** Page neutrals tinted with the store's hue, so the whole page belongs to the store. */
type Surfaces = { page: string; card: string; muted: string; border: string; input: string; foreground: string; mutedForeground: string };

export type BrandPalette = { light: Swatch; dark: Swatch; surfaces: { light: Surfaces; dark: Surfaces } };

/**
 * The store's colours for light and dark mode, every pair readable (4.5:1).
 * Light mode uses the colours as chosen (darkened only if text would not read on them).
 * Dark mode does not paint large areas in bright colour on a black page: the header becomes a
 * deep shade of the brand with white text, and buttons and the accent become softer, lighter
 * tints of the same hues with dark text, so the store keeps its identity without glare.
 */
export function deriveBrandPalette(primary: string, accentInput?: string | null): BrandPalette {
  const base = HEX_COLOR.test(primary) ? primary.toUpperCase() : DEFAULT_STORE_BRAND;
  const accentBase = accentInput && HEX_COLOR.test(accentInput) ? accentInput.toUpperCase() : DEFAULT_STORE_ACCENT;

  const light = readableOnLight(base);
  const lightAccent = readableOnLight(accentBase);

  const [, sat, lig] = rgbToHsl(hexToRgb(base));
  // Deep header: a little lighter than the page so the band still shows, never brighter than 26%.
  let darkHeader = tone(base, Math.min(0.26, Math.max(0.17, lig * 0.6)), Math.min(sat, 0.55));
  // Bright hues such as yellow look lighter at the same lightness: deepen until white text is clearly on top.
  for (let i = 0; i < 20 && contrast(darkHeader, LIGHT_TEXT) < 9; i++) darkHeader = shiftLightness(darkHeader, -0.02);
  const darkBrand = readableOnDark(tone(base, 0.66, Math.min(sat, 0.6)));
  const darkAccent = readableOnDark(tone(accentBase, 0.68, 0.75));

  const n = (l: number, maxSat: number) => tone(base, l, Math.min(sat, maxSat));
  const surfaces = {
    light: { page: n(0.98, 0.25), card: "#FFFFFF", muted: n(0.95, 0.2), border: n(0.89, 0.15), input: n(0.6, 0.1), foreground: n(0.12, 0.2), mutedForeground: n(0.4, 0.12) },
    dark: { page: n(0.07, 0.18), card: n(0.11, 0.16), muted: n(0.15, 0.14), border: n(0.22, 0.12), input: n(0.45, 0.1), foreground: n(0.95, 0.1), mutedForeground: n(0.72, 0.1) },
  };

  // Buttons must stand out from the page (3:1): very pale colours are deepened for buttons only.
  let lightButton = light;
  for (let i = 0; i < 25 && (contrast(lightButton, surfaces.light.page) < 3 || contrast(lightButton, bestText(lightButton)) < 4.5); i++) lightButton = shiftLightness(lightButton, -0.04);

  return {
    surfaces,
    light: { brand: lightButton, onBrand: bestText(lightButton), header: light, onHeader: bestText(light), accent: lightAccent, onAccent: bestText(lightAccent) },
    dark: { brand: darkBrand, onBrand: bestText(darkBrand), header: darkHeader, onHeader: bestText(darkHeader), accent: darkAccent, onAccent: bestText(darkAccent) },
  };
}
