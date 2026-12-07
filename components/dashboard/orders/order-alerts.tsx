"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { checkNewOrdersAction } from "@/app/(dashboard)/d/(app)/alerts-actions";

export const POLL_MS = 20_000;

let audio: AudioContext | null = null;

/** Two short tones. Browsers only allow sound after the person has touched the page once. */
function chime() {
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") void audio.resume();
    const now = audio.currentTime;
    [880, 1320].forEach((freq, i) => {
      const osc = audio!.createOscillator();
      const gain = audio!.createGain();
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, now + i * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.3, now + i * 0.18 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.18 + 0.16);
      osc.connect(gain).connect(audio!.destination);
      osc.start(now + i * 0.18);
      osc.stop(now + i * 0.18 + 0.17);
    });
  } catch {
    // No sound available: the badge and notification still show.
  }
}

export function swScope(basePath: string): string {
  return `${basePath}/`;
}

/**
 * While the dashboard is open: checks for new orders every 20 seconds (and when the tab comes
 * back), plays a chime, shows a notification if allowed, refreshes the badge and the tab title.
 */
export function OrderAlerts({ basePath, initialLatest, initialCount }: { basePath: string; initialLatest: number | null; initialCount: number }) {
  const t = useTranslations("alerts");
  const router = useRouter();
  const latest = useRef(initialLatest ?? 0);
  const baseTitle = useRef<string | null>(null);

  useEffect(() => {
    if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js", { scope: swScope(basePath) }).catch(() => {});
    const unlock = () => {
      audio ??= new AudioContext();
      void audio.resume().catch(() => {});
    };
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => window.removeEventListener("pointerdown", unlock);
  }, [basePath]);

  useEffect(() => {
    const setTitle = (count: number) => {
      baseTitle.current ??= document.title.replace(/^\(\d+\+?\)\s*/, "");
      document.title = count > 0 ? `(${count}) ${baseTitle.current}` : baseTitle.current;
    };
    setTitle(initialCount);
    let stopped = false;
    const check = async () => {
      if (stopped || document.visibilityState !== "visible") return;
      try {
        const state = await checkNewOrdersAction();
        setTitle(state.count);
        if (state.latest && state.latest.orderNumber > latest.current) {
          latest.current = state.latest.orderNumber;
          chime();
          if ("Notification" in window && Notification.permission === "granted") {
            const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration(swScope(basePath)) : undefined;
            const title = t("pushTitle", { number: state.latest.orderNumber });
            const options = { body: state.latest.customerName, tag: `order-${state.latest.id}`, icon: "/icon-192.png", data: { url: `${basePath}/orders/${state.latest.id}` } };
            if (reg) await reg.showNotification(title, options);
            else new Notification(title, options);
          }
          router.refresh();
        }
      } catch {
        // Offline or signed out: try again on the next tick.
      }
    };
    const timer = window.setInterval(check, POLL_MS);
    const onVisible = () => void check();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [basePath, initialCount, router, t]);

  return null;
}
