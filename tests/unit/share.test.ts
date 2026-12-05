import { describe, expect, it } from "vitest";
import { whatsappShareUrl } from "@/lib/share";

describe("whatsappShareUrl", () => {
  it("encodes Arabic text and the store URL", () => {
    const url = whatsappShareUrl("تسوّق من أحذية علي: https://matjari-beta.vercel.app/_s/shoes-ali");
    expect(url.startsWith("https://wa.me/?text=")).toBe(true);
    expect(decodeURIComponent(url.slice("https://wa.me/?text=".length))).toBe("تسوّق من أحذية علي: https://matjari-beta.vercel.app/_s/shoes-ali");
  });
});
