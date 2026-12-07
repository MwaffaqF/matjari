"use client";

import { BellRing, BellOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { removePushSubscriptionAction, savePushSubscriptionAction, testPushAction } from "@/app/(dashboard)/d/(app)/alerts-actions";
import { Button } from "@/components/ui/button";
import { swScope } from "./order-alerts";

type State = "loading" | "unsupported" | "ios_install" | "denied" | "off" | "on";

function keyToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

async function currentState(basePath: string): Promise<State> {
  const pushable = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (!pushable) return isIos() && !isStandalone() ? "ios_install" : "unsupported";
  if (Notification.permission === "denied") return "denied";
  const reg = await navigator.serviceWorker.getRegistration(swScope(basePath));
  const sub = await reg?.pushManager.getSubscription();
  return sub && Notification.permission === "granted" ? "on" : "off";
}

/** "Order alerts on this phone": turns on push notifications for new orders. */
export function AlertsCard({ basePath, vapidPublicKey }: { basePath: string; vapidPublicKey: string }) {
  const t = useTranslations("alerts");
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    currentState(basePath).then((s) => live && setState(s), () => live && setState("unsupported"));
    return () => {
      live = false;
    };
  }, [basePath]);

  const turnOn = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: swScope(basePath) });
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "denied" : "off");
        return;
      }
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(vapidPublicKey) }));
      const json = sub.toJSON();
      const res = await savePushSubscriptionAction({ endpoint: json.endpoint ?? "", keys: { p256dh: json.keys?.p256dh ?? "", auth: json.keys?.auth ?? "" } });
      if (!res.ok) throw new Error("save failed");
      setState("on");
    } catch {
      setMessage(t("failed"));
    } finally {
      setBusy(false);
    }
  };

  const turnOff = async () => {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.getRegistration(swScope(basePath));
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await removePushSubscriptionAction(sub.endpoint);
        await sub.unsubscribe();
      }
      setState("off");
    } finally {
      setBusy(false);
    }
  };

  const test = async () => {
    setBusy(true);
    const { sent } = await testPushAction();
    setMessage(sent > 0 ? t("testSent") : t("failed"));
    setBusy(false);
  };

  if (state === "loading") return null;
  return (
    <div className="flex flex-col gap-3 rounded-xl border bg-card p-4" data-testid="alerts-card">
      <div className="flex items-start gap-3">
        {state === "on" ? <BellRing aria-hidden className="mt-0.5 size-5 text-link" /> : <BellOff aria-hidden className="mt-0.5 size-5 text-muted-foreground" />}
        <div className="flex flex-col gap-1">
          <span className="font-medium">{state === "on" ? t("onTitle") : t("offTitle")}</span>
          <span className="text-sm text-muted-foreground">{t(`hint.${state}`)}</span>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {state === "off" ? (
          <Button type="button" variant="brand" onClick={turnOn} disabled={busy}>
            {t("turnOn")}
          </Button>
        ) : null}
        {state === "on" ? (
          <>
            <Button type="button" variant="outline" onClick={test} disabled={busy}>
              {t("test")}
            </Button>
            <Button type="button" variant="ghost" onClick={turnOff} disabled={busy}>
              {t("turnOff")}
            </Button>
          </>
        ) : null}
      </div>
      {message ? (
        <p role="status" className="text-sm">
          {message}
        </p>
      ) : null}
    </div>
  );
}
