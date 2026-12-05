"use client";

import { Check, Copy, Download, MessageCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { renderSVG } from "uqr";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { whatsappShareUrl } from "@/lib/share";

export function ShareCard({ url, storeName }: { url: string; storeName: string }) {
  const t = useTranslations("dashboard");
  const [copied, setCopied] = useState(false);
  const svg = renderSVG(url, { border: 2 });
  const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

  const copy = async () => {
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const downloadPng = () => {
    const img = new Image();
    img.onload = () => {
      const size = 1024;
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size + 120;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, size, size);
      ctx.fillStyle = "#1A1A1A";
      ctx.font = "bold 56px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(storeName, size / 2, size + 80);
      const a = document.createElement("a");
      a.href = canvas.toDataURL("image/png");
      a.download = "store-qr.png";
      a.click();
    };
    img.src = svgDataUrl;
  };

  return (
    <Card>
      <CardTitle className="text-base">{t("share")}</CardTitle>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={copy}>
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          <span aria-live="polite">{copied ? t("copied") : t("copyLink")}</span>
        </Button>
        <a
          href={whatsappShareUrl(t("shareText", { store: storeName, url }))}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonVariants({ variant: "outline" })}
        >
          <MessageCircle aria-hidden />
          {t("shareWhatsapp")}
        </a>
      </div>
      <div className="flex items-center gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element -- inline generated SVG */}
        <img src={svgDataUrl} alt={t("qrCode")} width={128} height={128} className="rounded-md border bg-white" />
        <Button type="button" variant="outline" onClick={downloadPng}>
          <Download aria-hidden />
          {t("downloadQr")}
        </Button>
      </div>
    </Card>
  );
}
