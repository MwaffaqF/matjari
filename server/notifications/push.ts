import "server-only";
import webpush, { type PushSubscription as WebPushSubscription } from "web-push";
import { z } from "zod";
import { scopedDb, unscopedDb } from "@/server/db/client";
import { env } from "@/server/env";

/**
 * Web push for new orders. The VAPID key pair is created on first use and kept in PlatformSetting
 * `vapidKeys` (server-side only: never sent to the browser except the public key), so no setup is
 * needed on Vercel.
 */
type VapidKeys = { publicKey: string; privateKey: string };
const VAPID_SETTING = "vapidKeys";

let cached: VapidKeys | null = null;

export async function getVapidKeys(): Promise<VapidKeys> {
  if (cached) return cached;
  const row = await unscopedDb.platformSetting.findUnique({ where: { key: VAPID_SETTING } });
  const parsed = z.object({ publicKey: z.string().min(20), privateKey: z.string().min(20) }).safeParse(row?.value);
  if (parsed.success) return (cached = parsed.data);
  const fresh = webpush.generateVAPIDKeys();
  // Two first requests at once: the second insert is ignored and both read the stored pair.
  await unscopedDb.platformSetting.createMany({ data: [{ key: VAPID_SETTING, value: { ...fresh } }], skipDuplicates: true });
  const stored = await unscopedDb.platformSetting.findUniqueOrThrow({ where: { key: VAPID_SETTING } });
  return (cached = stored.value as VapidKeys);
}

/** For tests. */
export function resetVapidCache(): void {
  cached = null;
}

export async function getVapidPublicKey(): Promise<string> {
  return (await getVapidKeys()).publicKey;
}

/**
 * The server POSTs to the endpoint, so only the browsers' push services are accepted (no requests
 * to arbitrary or internal hosts).
 */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^([a-z0-9-]+\.)*push\.apple\.com$/, /^([a-z0-9-]+\.)*notify\.windows\.com$/];

export function isPushServiceUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === "https:" && u.port === "" && PUSH_HOSTS.some((re) => re.test(u.hostname));
  } catch {
    return false;
  }
}

export const subscriptionSchema = z.object({
  endpoint: z.string().max(1000).refine(isPushServiceUrl, "unknown push service"),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(8).max(100) }),
});
export type SubscriptionInput = z.input<typeof subscriptionSchema>;

/**
 * Saves this browser for the member's store. An endpoint belongs to one browser, so a previous row
 * for the same endpoint (another store or account on this device) is replaced.
 */
export async function savePushSubscription(userId: string, storeId: string, input: SubscriptionInput, userAgent?: string | null) {
  const sub = subscriptionSchema.parse(input);
  await unscopedDb.pushSubscription.deleteMany({ where: { endpoint: sub.endpoint } });
  await scopedDb(storeId).pushSubscription.create({
    data: { userId, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth, userAgent: userAgent?.slice(0, 300) ?? null },
  });
}

export async function removePushSubscription(storeId: string, endpoint: string): Promise<void> {
  await scopedDb(storeId).pushSubscription.deleteMany({ where: { endpoint } });
}

export type PushPayload = { title: string; body: string; url: string; tag: string };

type Sender = (sub: WebPushSubscription, payload: string, options: webpush.RequestOptions) => Promise<unknown>;
let sender: Sender = (sub, payload, options) => webpush.sendNotification(sub, payload, options);

/** For tests: replace the network call. */
export function setPushSender(fn: Sender | null): void {
  sender = fn ?? ((sub, payload, options) => webpush.sendNotification(sub, payload, options));
}

/**
 * Sends one notification to every saved browser of the store (or of one member). Browsers that
 * were unsubscribed (404/410) are removed. Never throws: a push failure must not break an order.
 */
export async function sendStorePush(storeId: string, payload: PushPayload, opts: { userId?: string } = {}): Promise<number> {
  try {
    const db = scopedDb(storeId);
    const subs = await db.pushSubscription.findMany({ where: opts.userId ? { userId: opts.userId } : {} });
    if (subs.length === 0) return 0;
    const keys = await getVapidKeys();
    const options: webpush.RequestOptions = {
      TTL: 3600,
      urgency: "high",
      vapidDetails: { subject: `https://${env.ROOT_DOMAIN.split(":")[0]}`, publicKey: keys.publicKey, privateKey: keys.privateKey },
    };
    const body = JSON.stringify(payload);
    let sent = 0;
    await Promise.all(
      subs.map(async (s) => {
        try {
          await sender({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, options);
          sent++;
        } catch (error) {
          const status = (error as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) await db.pushSubscription.deleteMany({ where: { id: s.id } });
          else console.error("web push failed", status ?? error);
        }
      }),
    );
    return sent;
  } catch (error) {
    console.error("web push failed", error);
    return 0;
  }
}
