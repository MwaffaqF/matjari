import { describe, expect, it } from "vitest";
import { isInternalPath, requestHost, resolveSection, routingOptions } from "@/server/routing/resolve-section";

const R = "matjari.localhost:3000";
const DEV = { devFallbacks: true };

describe("resolveSection", () => {
  it("routes the admin host", () => {
    expect(resolveSection("admin.matjari.localhost:3000", "/requests", R)).toEqual({ section: "admin", rewrite: "/a/requests" });
  });
  it("routes the dashboard host", () => {
    expect(resolveSection("my.matjari.localhost:3000", "/", R)).toEqual({ section: "dashboard", rewrite: "/d" });
  });
  it("routes store subdomains, case-insensitively", () => {
    expect(resolveSection("shoes-ali.matjari.localhost:3000", "/p/1", R)).toEqual({ section: "storefront", slug: "shoes-ali", rewrite: "/s/shoes-ali/p/1" });
    expect(resolveSection("SHOES-ALI.matjari.localhost:3000", "/", R)).toMatchObject({ slug: "shoes-ali" });
  });
  it("routes the root and www to marketing", () => {
    expect(resolveSection("matjari.localhost:3000", "/", R)).toEqual({ section: "marketing", rewrite: "/m" });
    expect(resolveSection("www.matjari.localhost:3000", "/", R)).toEqual({ section: "marketing", rewrite: "/m" });
  });
  it("routes unknown hosts to marketing", () => {
    expect(resolveSection("example.com", "/", R)).toEqual({ section: "marketing", rewrite: "/m" });
  });
  it("supports path fallbacks without subdomains", () => {
    expect(resolveSection("localhost:3000", "/_admin/requests", "localhost:3000", DEV)).toEqual({ section: "admin", rewrite: "/a/requests" });
    expect(resolveSection("localhost:3000", "/_dashboard", "localhost:3000", DEV)).toEqual({ section: "dashboard", rewrite: "/d" });
    expect(resolveSection("localhost:3000", "/_s/shoes-ali", "localhost:3000", DEV)).toMatchObject({ section: "storefront", slug: "shoes-ali" });
  });
  it("does not allow direct access to internal prefixes", () => {
    expect(resolveSection("my.matjari.localhost:3000", "/a/requests", R)).toEqual({ section: "dashboard", rewrite: "/d/a/requests" });
  });
  it("does not honour path fallbacks without the dev flag", () => {
    expect(resolveSection("localhost:3000", "/_admin/requests", "localhost:3000")).toEqual({ section: "marketing", rewrite: "/m/_admin/requests" });
    expect(resolveSection("localhost:3000", "/_s/shoes-ali", "localhost:3000")).toEqual({ section: "marketing", rewrite: "/m/_s/shoes-ali" });
  });
  it("handles an uppercase ADMIN host", () => {
    expect(resolveSection("ADMIN.matjari.localhost:3000", "/requests", R)).toEqual({ section: "admin", rewrite: "/a/requests" });
  });
  it("rewrites dotted storefront paths", () => {
    expect(resolveSection("shoes-ali.matjari.localhost:3000", "/p/x.y", R)).toEqual({ section: "storefront", slug: "shoes-ali", rewrite: "/s/shoes-ali/p/x.y" });
  });
});

describe("resolveSection in preview path mode", () => {
  const P = "matjari-preview.vercel.app";
  const PREVIEW = { previewPaths: true };
  it("routes section prefixes on the root host", () => {
    expect(resolveSection(P, "/_admin", P, PREVIEW)).toEqual({ section: "admin", rewrite: "/a" });
    expect(resolveSection(P, "/_admin/requests", P, PREVIEW)).toEqual({ section: "admin", rewrite: "/a/requests" });
    expect(resolveSection(P, "/_dashboard/signup", P, PREVIEW)).toEqual({ section: "dashboard", rewrite: "/d/signup" });
  });
  it("rewrites /_s/{slug}/... to the storefront, lowercasing the slug", () => {
    expect(resolveSection(P, "/_s/shoes-ali/x", P, PREVIEW)).toEqual({ section: "storefront", slug: "shoes-ali", rewrite: "/s/shoes-ali/x" });
    expect(resolveSection(P, "/_s/Shoes-Ali", P, PREVIEW)).toEqual({ section: "storefront", slug: "shoes-ali", rewrite: "/s/shoes-ali" });
  });
  it("sends unknown and unprefixed paths to marketing", () => {
    expect(resolveSection(P, "/", P, PREVIEW)).toEqual({ section: "marketing", rewrite: "/m" });
    expect(resolveSection(P, "/pricing", P, PREVIEW)).toEqual({ section: "marketing", rewrite: "/m/pricing" });
    expect(resolveSection(P, "/_s", P, PREVIEW)).toEqual({ section: "marketing", rewrite: "/m/_s" });
    expect(resolveSection(P, "/_other/x", P, PREVIEW)).toEqual({ section: "marketing", rewrite: "/m/_other/x" });
  });
  it("still treats internal prefixes as internal (the proxy answers 404)", () => {
    for (const p of ["/a/requests", "/d", "/s/shoes-ali", "/m"]) expect(isInternalPath(p)).toBe(true);
    for (const p of ["/_admin/requests", "/_dashboard", "/_s/shoes-ali"]) expect(isInternalPath(p)).toBe(false);
  });
  it("keeps subdomain routing working alongside path routing", () => {
    expect(resolveSection(`admin.${P}`, "/requests", P, PREVIEW)).toEqual({ section: "admin", rewrite: "/a/requests" });
  });
  it("only applies prefixes on the root host", () => {
    expect(resolveSection("example.com", "/_admin", P, PREVIEW)).toEqual({ section: "marketing", rewrite: "/m/_admin" });
  });
});

describe("routingOptions", () => {
  it("enables dev fallbacks only outside production", () => {
    expect(routingOptions({ nodeEnv: "development", previewPathRouting: false })).toEqual({ devFallbacks: true, previewPaths: false });
    expect(routingOptions({ nodeEnv: "test", previewPathRouting: false })).toEqual({ devFallbacks: true, previewPaths: false });
    expect(routingOptions({ nodeEnv: "production", previewPathRouting: false })).toEqual({ devFallbacks: false, previewPaths: false });
  });
  it("honours preview path routing in production", () => {
    expect(routingOptions({ nodeEnv: "production", previewPathRouting: true })).toEqual({ devFallbacks: false, previewPaths: true });
  });
});

describe("isInternalPath", () => {
  it("blocks internal prefixes as full segments", () => {
    for (const p of ["/a/x", "/a", "/d", "/s/slug", "/m", "/a/requests/foo.bar"]) expect(isInternalPath(p)).toBe(true);
  });
  it("routes lookalike paths", () => {
    for (const p of ["/", "/api-docs", "/apparel", "/products", "/_admin"]) expect(isInternalPath(p)).toBe(false);
  });
});

describe("requestHost", () => {
  it("uses Host when it is under ROOT_DOMAIN and ignores a spoofed x-forwarded-host", () => {
    expect(requestHost("shop-x.matjari.localhost:3000", "admin.matjari.localhost:3000", R)).toBe("shop-x.matjari.localhost:3000");
    expect(requestHost("matjari.localhost:3000", "admin.matjari.localhost:3000", R)).toBe("matjari.localhost:3000");
    expect(requestHost("My.Matjari.localhost:3000", null, R)).toBe("my.matjari.localhost:3000");
  });

  it("ignores a comma list on a real host", () => {
    expect(requestHost("shop-x.matjari.localhost:3000", "admin.matjari.localhost:3000, shop-x.matjari.localhost:3000", R)).toBe(
      "shop-x.matjari.localhost:3000",
    );
  });

  it("on a loopback Host accepts a platform x-forwarded-host (last comma entry)", () => {
    expect(requestHost("localhost:3000", "my.matjari.localhost:3000", R)).toBe("my.matjari.localhost:3000");
    expect(requestHost("localhost:3000", "evil.example, admin.matjari.localhost:3000 ", R)).toBe("admin.matjari.localhost:3000");
    expect(requestHost("localhost:3000", "matjari.localhost:3000", R)).toBe("matjari.localhost:3000");
  });

  it("on a loopback Host rejects a foreign or multi-label forwarded host", () => {
    expect(requestHost("localhost:3000", "evil.example", R)).toBe("localhost:3000");
    expect(requestHost("localhost:3000", "admin.matjari.localhost:3000, evil.example", R)).toBe("localhost:3000");
    expect(requestHost("localhost:3000", "a.b.matjari.localhost:3000", R)).toBe("localhost:3000");
    expect(requestHost("localhost:3000", "xmatjari.localhost:3000", R)).toBe("localhost:3000");
    expect(requestHost(null, null, R)).toBe("");
  });
});
