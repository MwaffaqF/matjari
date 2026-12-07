import "server-only";
import { unscopedDb } from "@/server/db/client";
import { whatsappUrl } from "@/server/lib/whatsapp";

/** Keys an admin may read or edit. `vapidKeys` (web push, server/notifications/push.ts) holds a private key and is deliberately not one of them. */
export type PlatformSettingKey = "supportWhatsapp";

/** The stored JSON value of a platform setting, or null when it is not set. */
export async function getPlatformSetting(key: PlatformSettingKey): Promise<unknown> {
  const row = await unscopedDb.platformSetting.findUnique({ where: { key } });
  return row?.value ?? null;
}

/** WhatsApp link for platform support, or null when `supportWhatsapp` is empty. */
export async function getSupportWhatsappUrl(): Promise<string | null> {
  return whatsappUrl(await getPlatformSetting("supportWhatsapp"));
}
