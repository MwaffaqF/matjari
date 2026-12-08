"use client";

import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { uploadImageAction } from "@/app/(dashboard)/d/(app)/upload-action";
import { FormError } from "@/components/form/form-error";
import { Button } from "@/components/ui/button";
import type { ErrorKey } from "@/lib/form-state";
import { downsizeImage } from "@/lib/client-resize";

/**
 * Picks a photo (camera or gallery), shrinks it, uploads it and keeps the resulting URL in a
 * hidden input named `name`, so the surrounding form saves it with its other fields.
 */
export function ImagePicker({
  kind,
  name,
  label,
  hint,
  initialUrl,
  shape = "square",
  onChange,
}: {
  kind: "logo" | "cover" | "product" | "category" | "banner";
  name: string;
  label: string;
  hint?: string;
  initialUrl: string | null;
  shape?: "square" | "wide";
  onChange?: (url: string | null) => void;
}) {
  const t = useTranslations("settings");
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState(initialUrl);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ErrorKey>();

  const set = (next: string | null) => {
    setUrl(next);
    onChange?.(next);
  };

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError(undefined);
    try {
      const blob = await downsizeImage(file);
      if (blob.size > 4 * 1024 * 1024) {
        setError("image_too_large");
        return;
      }
      const fd = new FormData();
      fd.set("kind", kind);
      fd.set("file", new File([blob], "upload.jpg", { type: blob.type || "image/jpeg" }));
      const result = await uploadImageAction(fd);
      if (result.ok) set(result.url);
      else setError(result.error);
    } catch {
      setError("storage_failed");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  // A photo chosen while the page was still loading (before this script ran) is uploaded now.
  useEffect(() => {
    const early = input.current?.files?.[0];
    if (early) void pick(early);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on mount
  }, []);

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {hint ? <p className="text-sm text-muted-foreground">{hint}</p> : null}
      <input type="hidden" name={name} value={url ?? ""} />
      <div className={shape === "wide" ? "flex flex-col gap-3" : "flex items-center gap-3"}>
        <div
          className={
            (shape === "wide" ? "aspect-[16/9] w-full" : "size-24 shrink-0") +
            " flex items-center justify-center overflow-hidden rounded-xl border bg-muted"
          }
        >
          {url ? (
            // eslint-disable-next-line @next/next/no-img-element -- uploaded image on the storage host
            <img src={url} alt="" className="size-full object-cover" />
          ) : (
            <ImagePlus aria-hidden className="size-8 text-muted-foreground" />
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            ref={input}
            id={id}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
            className="sr-only"
            onChange={(e) => pick(e.target.files?.[0])}
            disabled={busy}
          />
          <Button type="button" variant="outline" disabled={busy} aria-busy={busy} onClick={() => input.current?.click()}>
            {busy ? <Loader2 aria-hidden className="animate-spin" /> : <ImagePlus aria-hidden />}
            {busy ? t("uploading") : url ? t("changePhoto") : t("choosePhoto")}
          </Button>
          {url && !busy ? (
            <Button type="button" variant="outline" onClick={() => set(null)}>
              <Trash2 aria-hidden />
              {t("removePhoto")}
            </Button>
          ) : null}
        </div>
      </div>
      <FormError error={error} />
    </div>
  );
}
