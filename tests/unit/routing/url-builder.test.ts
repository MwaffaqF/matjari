import { describe, expect, it } from "vitest";
import { createUrls, joinPath } from "@/server/routing/url-builder";

describe("url builder in subdomain mode", () => {
  const urls = createUrls({ rootDomain: "matjari.localhost:3000", previewPaths: false, secure: false });

  it("keeps in-section paths as they are", () => {
    expect(urls.sectionPath("dashboard", "/")).toBe("/");
    expect(urls.sectionPath("dashboard", "/request")).toBe("/request");
    expect(urls.sectionPath("admin", "/login")).toBe("/login");
    expect(urls.sectionPath("marketing", "/")).toBe("/");
    expect(urls.sectionPrefix("dashboard")).toBe("");
    expect(urls.sectionPrefix("admin")).toBe("");
  });

  it("builds absolute cross-section URLs on each section's host", () => {
    expect(urls.sectionUrl("dashboard", "/signup")).toBe("http://my.matjari.localhost:3000/signup");
    expect(urls.sectionUrl("admin", "/requests")).toBe("http://admin.matjari.localhost:3000/requests");
    expect(urls.sectionUrl("marketing", "/")).toBe("http://matjari.localhost:3000");
  });

  it("builds store links on subdomains", () => {
    expect(urls.storeUrl("shoes-ali")).toBe("http://shoes-ali.matjari.localhost:3000");
    expect(urls.storeDisplayHost("shoes-ali")).toBe("shoes-ali.matjari.localhost:3000");
    expect(urls.storeDisplayTemplate()).toEqual({ prefix: "", suffix: ".matjari.localhost:3000" });
  });

  it("uses https when secure", () => {
    const prod = createUrls({ rootDomain: "matjari.app", previewPaths: false, secure: true });
    expect(prod.sectionUrl("dashboard", "/signup")).toBe("https://my.matjari.app/signup");
    expect(prod.storeUrl("x")).toBe("https://x.matjari.app");
  });
});

describe("url builder in preview path mode", () => {
  const urls = createUrls({ rootDomain: "matjari-preview.vercel.app", previewPaths: true, secure: true });

  it("prefixes in-section paths", () => {
    expect(urls.sectionPath("dashboard", "/")).toBe("/_dashboard");
    expect(urls.sectionPath("dashboard", "/request")).toBe("/_dashboard/request");
    expect(urls.sectionPath("admin", "/")).toBe("/_admin");
    expect(urls.sectionPath("admin", "/change-password")).toBe("/_admin/change-password");
    expect(urls.sectionPath("marketing", "/")).toBe("/");
    expect(urls.sectionPrefix("dashboard")).toBe("/_dashboard");
    expect(urls.sectionPrefix("admin")).toBe("/_admin");
    expect(urls.sectionPrefix("marketing")).toBe("");
  });

  it("builds absolute cross-section URLs on the one host", () => {
    expect(urls.sectionUrl("dashboard", "/signup")).toBe("https://matjari-preview.vercel.app/_dashboard/signup");
    expect(urls.sectionUrl("admin", "/")).toBe("https://matjari-preview.vercel.app/_admin");
    expect(urls.sectionUrl("marketing", "/")).toBe("https://matjari-preview.vercel.app");
  });

  it("builds store links under /_s/", () => {
    expect(urls.storeUrl("shoes-ali")).toBe("https://matjari-preview.vercel.app/_s/shoes-ali");
    expect(urls.storeDisplayHost("shoes-ali")).toBe("matjari-preview.vercel.app/_s/shoes-ali");
    expect(urls.storeDisplayTemplate()).toEqual({ prefix: "matjari-preview.vercel.app/_s/", suffix: "" });
  });
});

describe("joinPath", () => {
  it("joins a section prefix and a section-relative path", () => {
    expect(joinPath("", "/")).toBe("/");
    expect(joinPath("", "/orders")).toBe("/orders");
    expect(joinPath("/_dashboard", "/")).toBe("/_dashboard");
    expect(joinPath("/_dashboard", "/orders")).toBe("/_dashboard/orders");
    expect(joinPath("/_dashboard", "/?x=1")).toBe("/_dashboard?x=1");
  });
  it("refuses paths that are not section-relative", () => {
    expect(() => joinPath("", "orders")).toThrow();
    expect(() => joinPath("", "//evil.example")).toThrow();
    expect(() => joinPath("", "/\\evil.example")).toThrow();
    expect(() => joinPath("/_dashboard", "/\\evil.example")).toThrow();
  });
});
