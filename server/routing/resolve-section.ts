import { PREVIEW_PREFIX } from "./url-builder";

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
  const head = `/${first}`;
  if (head === PREVIEW_PREFIX.admin) return { section: "admin", rewrite: join("/a", rest) };
  if (head === PREVIEW_PREFIX.dashboard) return { section: "dashboard", rewrite: join("/d", rest) };
  if (head === PREVIEW_PREFIX.storefront && second) {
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

export type RoutingOptions = {
  /** Path prefixes on the root host in development (local work without subdomains). */
  devFallbacks?: boolean;
  /** Path prefixes on the root host in any environment (PREVIEW_PATH_ROUTING, single-host deploys). */
  previewPaths?: boolean;
};

/** The proxy's routing options: dev fallbacks never apply in production; preview paths follow the flag. */
export function routingOptions(input: { nodeEnv: string; previewPathRouting: boolean }): Required<RoutingOptions> {
  return { devFallbacks: input.nodeEnv !== "production", previewPaths: input.previewPathRouting };
}

export function resolveSection(
  host: string,
  pathname: string,
  rootDomain: string,
  opts: RoutingOptions = {},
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

  if (h === root && (opts.devFallbacks || opts.previewPaths)) {
    const fallback = fromPathFallback(pathname);
    if (fallback) return fallback;
  }
  // Unknown hosts (custom domains come in a later plan) fall through to marketing.
  return { section: "marketing", rewrite: join("/m", pathname) };
}

/** True for the root domain itself or a single-label subdomain of it (admin., my., {slug}.). */
function isPlatformHost(host: string, root: string): boolean {
  if (host === root) return true;
  if (!host.endsWith(`.${root}`)) return false;
  const sub = host.slice(0, -root.length - 1);
  return sub.length > 0 && !sub.includes(".");
}

/**
 * The host to route by. `Host` wins whenever it is under ROOT_DOMAIN: a client-sent
 * `x-forwarded-host` is then ignored, so a storefront origin can never be served another
 * section. Only when `Host` is not under ROOT_DOMAIN (Next's internal loopback fetch that renders
 * a Server Action redirect, where `Host` is e.g. localhost:3000) is `x-forwarded-host` used: its
 * last comma entry, and only if it is the root domain or a single-label subdomain of it.
 */
export function requestHost(host: string | null, forwardedHost: string | null, rootDomain: string): string {
  const root = rootDomain.toLowerCase();
  const direct = (host ?? "").trim().toLowerCase();
  if (direct === root || direct.endsWith(`.${root}`)) return direct;
  const entries = (forwardedHost ?? "").split(",");
  const forwarded = entries[entries.length - 1].trim().toLowerCase();
  return forwarded && isPlatformHost(forwarded, root) ? forwarded : direct;
}
