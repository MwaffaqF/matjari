/** Social and web link normalization for store contact settings. */

export const SOCIAL_NETWORKS = ["instagram", "facebook", "tiktok", "snapchat", "x", "website"] as const;
export type SocialNetwork = (typeof SOCIAL_NETWORKS)[number];

const NETWORK_HOSTS: Record<Exclude<SocialNetwork, "website">, { hosts: string[]; base: string; handlePrefix?: string }> = {
  instagram: { hosts: ["instagram.com"], base: "https://instagram.com/" },
  facebook: { hosts: ["facebook.com", "fb.com", "m.facebook.com"], base: "https://facebook.com/" },
  tiktok: { hosts: ["tiktok.com"], base: "https://tiktok.com/", handlePrefix: "@" },
  snapchat: { hosts: ["snapchat.com"], base: "https://snapchat.com/add/" },
  x: { hosts: ["x.com", "twitter.com"], base: "https://x.com/" },
};

const HANDLE = /^[A-Za-z0-9._-]{1,60}$/;

function parseUrl(input: string): URL | null {
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(input) ? input : `https://${input}`;
  try {
    const url = new URL(withScheme);
    return url.protocol === "https:" || url.protocol === "http:" ? url : null;
  } catch {
    return null;
  }
}

function isPublicHostname(hostname: string): boolean {
  if (hostname === "localhost" || hostname.endsWith(".localhost") || hostname.endsWith(".local")) return false;
  if (/^[\d.]+$/.test(hostname) || hostname.includes(":")) return false; // IPv4 / IPv6 literals
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(hostname);
}

/** Canonical https URL for a handle or link on the given network, or null if it is not valid. */
export function normalizeSocialLink(network: SocialNetwork, raw: string): string | null {
  const input = raw.trim();
  if (input.length === 0 || input.length > 300) return null;

  if (network === "website") {
    if (!/^https?:\/\//i.test(input) && /^[a-z][a-z0-9+.-]*:/i.test(input)) return null;
    const url = parseUrl(input);
    if (!url || !isPublicHostname(url.hostname) || url.username || url.password) return null;
    return url.toString();
  }

  const spec = NETWORK_HOSTS[network];
  const looksLikeUrl = input.includes("/") || input.includes(".com");
  if (!looksLikeUrl) {
    const handle = input.replace(/^@/, "");
    return HANDLE.test(handle) ? `${spec.base}${spec.handlePrefix ?? ""}${handle}` : null;
  }
  const url = parseUrl(input);
  if (!url) return null;
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  if (!spec.hosts.includes(host)) return null;
  const segments = url.pathname.split("/").filter(Boolean);
  const first = network === "snapchat" && segments[0] === "add" ? segments[1] : segments[0];
  const handle = first?.replace(/^@/, "");
  if (!handle || !HANDLE.test(handle)) return null;
  return `${spec.base}${spec.handlePrefix ?? ""}${handle}`;
}

/** Google Maps / OpenStreetMap https link, or null. */
export function normalizeMapUrl(raw: string): string | null {
  const url = parseUrl(raw.trim());
  if (!url || url.protocol !== "https:") return null;
  const host = url.hostname.toLowerCase();
  const ok =
    host === "maps.app.goo.gl" ||
    host === "goo.gl" ||
    host === "maps.google.com" ||
    ((host === "google.com" || host === "www.google.com") && url.pathname.startsWith("/maps")) ||
    host === "openstreetmap.org" ||
    host === "www.openstreetmap.org" ||
    host === "osm.org";
  return ok ? url.toString() : null;
}
