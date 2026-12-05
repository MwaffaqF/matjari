import { beforeEach, describe, expect, it } from "vitest";
import { seed } from "@/prisma/seed";
import { unscopedDb } from "@/server/db/client";
import { whatsappUrl } from "@/server/lib/whatsapp";
import { getPlatformSetting, getSupportWhatsappUrl } from "@/server/settings/settings";
import { truncateAll } from "../../setup/db";

describe("whatsappUrl", () => {
  it("keeps only digits (Arabic-Indic digits converted)", () => {
    expect(whatsappUrl("+963 944-123 456")).toBe("https://wa.me/963944123456");
    expect(whatsappUrl("٠٠٩٦٣٩٤٤١٢٣٤٥٦")).toBe("https://wa.me/00963944123456");
  });

  it("is null for empty or non-string values", () => {
    expect(whatsappUrl("")).toBeNull();
    expect(whatsappUrl("  - ")).toBeNull();
    expect(whatsappUrl(null)).toBeNull();
    expect(whatsappUrl(963)).toBeNull();
  });
});

describe("platform settings", () => {
  beforeEach(async () => {
    await truncateAll();
  });

  it("returns null for a missing setting", async () => {
    expect(await getPlatformSetting("supportWhatsapp")).toBeNull();
    expect(await getSupportWhatsappUrl()).toBeNull();
  });

  it("is empty after seeding and becomes a link once set", async () => {
    await seed(unscopedDb);
    expect(await getPlatformSetting("supportWhatsapp")).toBe("");
    expect(await getSupportWhatsappUrl()).toBeNull();
    await unscopedDb.platformSetting.update({ where: { key: "supportWhatsapp" }, data: { value: "+963 944 000 111" } });
    expect(await getSupportWhatsappUrl()).toBe("https://wa.me/963944000111");
  });
});
