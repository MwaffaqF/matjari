import { describe, expect, it } from "vitest";
import { resolveSection } from "@/server/routing/resolve-section";

const R = "matjari.localhost:3000";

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
    expect(resolveSection("localhost:3000", "/_admin/requests", "localhost:3000")).toEqual({ section: "admin", rewrite: "/a/requests" });
    expect(resolveSection("localhost:3000", "/_dashboard", "localhost:3000")).toEqual({ section: "dashboard", rewrite: "/d" });
    expect(resolveSection("localhost:3000", "/_s/shoes-ali", "localhost:3000")).toMatchObject({ section: "storefront", slug: "shoes-ali" });
  });
  it("does not allow direct access to internal prefixes", () => {
    expect(resolveSection("my.matjari.localhost:3000", "/a/requests", R)).toEqual({ section: "dashboard", rewrite: "/d/a/requests" });
  });
});
