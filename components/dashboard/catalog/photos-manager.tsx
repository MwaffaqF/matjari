"use client";

import { ArrowLeft, ArrowRight, ImagePlus, Loader2, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { uploadImageAction } from "@/app/(dashboard)/d/(app)/upload-action";
import { FormError } from "@/components/form/form-error";
import { Button } from "@/components/ui/button";
import type { ErrorKey, FormState } from "@/lib/form-state";
import { downsizeImage } from "@/lib/client-resize";

type Photo = { id: string; url: string };
type Act = (fd: FormData) => Promise<FormState>;

/** Upload, order (first = cover) and remove a product's photos. */
export function PhotosManager({
  productId,
  photos,
  max,
  addAction,
  moveAction,
  deleteAction,
}: {
  productId: string;
  photos: Photo[];
  max: number;
  addAction: Act;
  moveAction: Act;
  deleteAction: Act;
}) {
  const t = useTranslations("catalog");
  const rtl = useLocale() === "ar";
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<ErrorKey>();
  const [busy, setBusy] = useState(false);
  const [pending, start] = useTransition();

  const run = (action: Act, fields: Record<string, string>) =>
    start(async () => {
      const fd = new FormData();
      for (const [k, v] of Object.entries(fields)) fd.set(k, v);
      const res = await action(fd);
      setError(res?.error);
    });

  const upload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setBusy(true);
    setError(undefined);
    try {
      for (const file of Array.from(files).slice(0, Math.max(0, max - photos.length))) {
        const blob = await downsizeImage(file);
        if (blob.size > 4 * 1024 * 1024) {
          setError("image_too_large");
          continue;
        }
        const fd = new FormData();
        fd.set("kind", "product");
        fd.set("file", new File([blob], "photo.jpg", { type: blob.type || "image/jpeg" }));
        const up = await uploadImageAction(fd);
        if (!up.ok) {
          setError(up.error);
          continue;
        }
        const add = new FormData();
        add.set("productId", productId);
        add.set("url", up.url);
        const res = await addAction(add);
        if (res?.error) setError(res.error);
      }
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  // Visual "earlier" is to the start side: right in Arabic, left in English.
  const EarlierIcon = rtl ? ArrowRight : ArrowLeft;
  const LaterIcon = rtl ? ArrowLeft : ArrowRight;

  // Photos chosen while the page was still loading (before this script ran) are uploaded now.
  useEffect(() => {
    if (input.current?.files?.length) void upload(input.current.files);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on mount
  }, []);

  return (
    <section className="flex flex-col gap-3 rounded-xl border bg-card p-4" aria-busy={busy || pending}>
      <h2 className="font-heading text-lg font-bold">{t("photos")}</h2>
      <p className="text-sm text-muted-foreground">{t("photosHint")}</p>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {photos.map((p, i) => (
          <li key={p.id} className="flex flex-col gap-1">
            <div className="relative aspect-square overflow-hidden rounded-lg border bg-muted">
              {/* eslint-disable-next-line @next/next/no-img-element -- store image on the storage host */}
              <img src={p.url} alt="" className="size-full object-cover" />
              {i === 0 ? <span className="absolute start-1 top-1 rounded-full bg-black/70 px-2 py-0.5 text-xs text-white">{t("cover")}</span> : null}
            </div>
            <div className="flex justify-between gap-1">
              <Button type="button" variant="outline" size="icon" disabled={i === 0 || pending} aria-label={`${t("moveEarlier")} ${i + 1}`} onClick={() => run(moveAction, { imageId: p.id, direction: "earlier" })}>
                <EarlierIcon aria-hidden />
              </Button>
              <Button type="button" variant="outline" size="icon" disabled={pending} aria-label={`${t("removePhoto")} ${i + 1}`} onClick={() => run(deleteAction, { imageId: p.id })}>
                <Trash2 aria-hidden />
              </Button>
              <Button type="button" variant="outline" size="icon" disabled={i === photos.length - 1 || pending} aria-label={`${t("moveLater")} ${i + 1}`} onClick={() => run(moveAction, { imageId: p.id, direction: "later" })}>
                <LaterIcon aria-hidden />
              </Button>
            </div>
          </li>
        ))}
      </ul>
      {photos.length < max ? (
        <>
          <input
            ref={input}
            id="product-photo-input"
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
            className="sr-only"
            onChange={(e) => upload(e.target.files)}
            disabled={busy}
            aria-label={t("addPhoto")}
          />
          <Button type="button" variant="outline" className="self-start" disabled={busy} onClick={() => input.current?.click()}>
            {busy ? <Loader2 aria-hidden className="animate-spin" /> : <ImagePlus aria-hidden />}
            {t("addPhoto")}
          </Button>
        </>
      ) : null}
      <FormError error={error} />
    </section>
  );
}
