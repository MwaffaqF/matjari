/**
 * Pure URL building for every section (no env, no `server-only`, so client components can use
 * `joinPath`). Server code uses the env-bound functions in ./urls.ts; nothing else builds
 * section URLs.
 *
 * Subdomain mode: marketing on ROOT_DOMAIN, dashboard on my.ROOT_DOMAIN, admin on
 * admin.ROOT_DOMAIN, stores on {slug}.ROOT_DOMAIN; in-section paths are host-relative.
 * Preview path mode (PREVIEW_PATH_ROUTING): everything on ROOT_DOMAIN, under /_dashboard,
 * /_admin and /_s/{slug}.
 */

export type AppSection = "marketing" | "dashboard" | "admin";

/** Path prefixes of preview path mode (also accepted as dev fallbacks by resolveSection). */
export const PREVIEW_PREFIX = { admin: "/_admin", dashboard: "/_dashboard", storefront: "/_s" } as const;

const SUBDOMAIN: Record<AppSection, string | null> = { marketing: null, dashboard: "my", admin: "admin" };

export type UrlConfig = { rootDomain: string; previewPaths: boolean; secure: boolean };

/** `prefix` + a section-relative `path` ("/" alone maps to the bare prefix). */
export function joinPath(prefix: string, path: string): string {
  // "//host" and "/\host" would leave the site (browsers treat a backslash like a slash).
  if (!path.startsWith("/") || path.startsWith("//") || path.startsWith("/\\")) {
    throw new Error(`not a section-relative path: ${path}`);
  }
  if (!prefix) return path;
  if (path === "/") return prefix;
  return path.startsWith("/?") || path.startsWith("/#") ? `${prefix}${path.slice(1)}` : `${prefix}${path}`;
}

export function createUrls(config: UrlConfig) {
  const root = config.rootDomain.toLowerCase();
  const scheme = config.secure ? "https" : "http";

  const sectionPrefix = (section: AppSection): string =>
    config.previewPaths && section !== "marketing" ? PREVIEW_PREFIX[section] : "";

  /** In-section href or redirect target for a section-relative path. */
  const sectionPath = (section: AppSection, path: string): string => joinPath(sectionPrefix(section), path);

  /** Absolute URL (with scheme) for a link into another section. */
  const sectionUrl = (section: AppSection, path: string): string => {
    const sub = config.previewPaths ? null : SUBDOMAIN[section];
    const host = sub ? `${sub}.${root}` : root;
    const rel = sectionPath(section, path);
    return `${scheme}://${host}${rel === "/" ? "" : rel}`;
  };

  /** How a store's address is written: `{prefix}{slug}{suffix}`. */
  const storeDisplayTemplate = (): { prefix: string; suffix: string } =>
    config.previewPaths ? { prefix: `${root}${PREVIEW_PREFIX.storefront}/`, suffix: "" } : { prefix: "", suffix: `.${root}` };

  /** A store's address as shown in the UI, without scheme. */
  const storeDisplayHost = (slug: string): string => {
    const { prefix, suffix } = storeDisplayTemplate();
    return `${prefix}${slug}${suffix}`;
  };

  /** Absolute URL of a store's front page. */
  const storeUrl = (slug: string): string => `${scheme}://${storeDisplayHost(slug)}`;

  return { sectionPrefix, sectionPath, sectionUrl, storeDisplayTemplate, storeDisplayHost, storeUrl };
}
