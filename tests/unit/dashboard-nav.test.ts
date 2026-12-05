import { describe, expect, it } from "vitest";
import { isActive, navHref } from "@/components/dashboard/nav-items";

describe("dashboard nav", () => {
  it("builds hrefs under the section prefix", () => {
    expect(navHref("", "/")).toBe("/");
    expect(navHref("", "/orders")).toBe("/orders");
    expect(navHref("/_dashboard", "/")).toBe("/_dashboard");
    expect(navHref("/_dashboard", "/orders")).toBe("/_dashboard/orders");
  });

  it("marks the active item in both modes", () => {
    expect(isActive("/", "", "/")).toBe(true);
    expect(isActive("/orders", "", "/")).toBe(false);
    expect(isActive("/orders/1", "", "/orders")).toBe(true);
    expect(isActive("/_dashboard", "/_dashboard", "/")).toBe(true);
    expect(isActive("/_dashboard/orders", "/_dashboard", "/")).toBe(false);
    expect(isActive("/_dashboard/orders", "/_dashboard", "/orders")).toBe(true);
    expect(isActive("/_dashboard/ordersx", "/_dashboard", "/orders")).toBe(false);
  });
});
