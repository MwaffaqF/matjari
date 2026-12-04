export const RESERVED_SLUGS: readonly string[] = [
  "admin", "my", "www", "api", "app", "mail", "static", "assets", "help",
  "support", "blog", "matjari", "store", "shop", "dashboard", "login", "signup",
];

export type SlugResult =
  | { ok: true; slug: string }
  | { ok: false; reason: "length" | "format" | "reserved" };

export function validateSlug(input: string): SlugResult {
  const slug = input.trim().toLowerCase();
  if (slug.length < 3 || slug.length > 40) return { ok: false, reason: "length" };
  if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(slug) || slug.includes("--")) {
    return { ok: false, reason: "format" };
  }
  if (RESERVED_SLUGS.includes(slug)) return { ok: false, reason: "reserved" };
  return { ok: true, slug };
}
