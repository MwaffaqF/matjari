export type ResolvedSection =
  | { section: "admin" | "dashboard" | "marketing"; rewrite: string }
  | { section: "storefront"; slug: string; rewrite: string };

const RESERVED_ADMIN = "admin";
const RESERVED_DASHBOARD = "my";
const RESERVED_ROOT = "www";

function join(prefix: string, pathname: string): string {
  return pathname === "/" ? prefix : `${prefix}${pathname}`;
}

function fromPathFallback(pathname: string): ResolvedSection | null {
  const [, first = "", second = ""] = pathname.split("/");
  const rest = pathname.slice(first.length + 1) || "/";
  if (first === "_admin") return { section: "admin", rewrite: join("/a", rest) };
  if (first === "_dashboard") return { section: "dashboard", rewrite: join("/d", rest) };
  if (first === "_s" && second) {
    const slug = second.toLowerCase();
    const afterSlug = rest.slice(second.length + 1) || "/";
    return { section: "storefront", slug, rewrite: join(`/s/${slug}`, afterSlug) };
  }
  return null;
}

const INTERNAL_PREFIXES = ["a", "d", "s", "m"];

/** True when the path addresses an internal route group directly (/a, /d, /s, /m as a full segment). */
export function isInternalPath(pathname: string): boolean {
  const first = pathname.split("/")[1] ?? "";
  return INTERNAL_PREFIXES.includes(first);
}

export function resolveSection(
  host: string,
  pathname: string,
  rootDomain: string,
  opts: { devFallbacks?: boolean } = {},
): ResolvedSection {
  const h = host.toLowerCase();
  const root = rootDomain.toLowerCase();
  const suffix = `.${root}`;

  if (h.endsWith(suffix)) {
    const sub = h.slice(0, -suffix.length);
    if (sub === RESERVED_ADMIN) return { section: "admin", rewrite: join("/a", pathname) };
    if (sub === RESERVED_DASHBOARD) return { section: "dashboard", rewrite: join("/d", pathname) };
    if (sub && sub !== RESERVED_ROOT && !sub.includes(".")) {
      return { section: "storefront", slug: sub, rewrite: join(`/s/${sub}`, pathname) };
    }
    return { section: "marketing", rewrite: join("/m", pathname) };
  }

  if (h === root && opts.devFallbacks) {
    const fallback = fromPathFallback(pathname);
    if (fallback) return fallback;
  }
  // Unknown hosts (custom domains come in a later plan) fall through to marketing.
  return { section: "marketing", rewrite: join("/m", pathname) };
}

/**
 * The host a request was addressed to. Next.js sets `x-forwarded-host` on every request, and it
 * is the only place the original host survives when a Server Action redirect is rendered through
 * Next's internal fetch to its own origin (whose `host` is then e.g. localhost:3000).
 */
export function requestHost(forwardedHost: string | null, host: string | null): string {
  return (forwardedHost ?? host ?? "").split(",")[0].trim();
}
