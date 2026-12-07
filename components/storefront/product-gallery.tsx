"use client";

import { ImageIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";

/** Swipeable photo slider (CSS scroll snap) with dots. Works in RTL and LTR. */
export function ProductGallery({ images, alt }: { images: string[]; alt: string }) {
  const t = useTranslations("shop");
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  if (images.length === 0) {
    return (
      <div className="flex aspect-square w-full items-center justify-center rounded-xl bg-muted">
        <ImageIcon aria-hidden className="size-10 text-muted-foreground" />
      </div>
    );
  }
  const onScroll = () => {
    const el = track.current;
    if (!el) return;
    setIndex(Math.round(Math.abs(el.scrollLeft) / el.clientWidth));
  };
  const go = (i: number) => {
    const el = track.current?.children[i] as HTMLElement | undefined;
    el?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "start" });
  };
  return (
    <div className="flex flex-col gap-2">
      <div
        ref={track}
        onScroll={onScroll}
        className="flex aspect-square w-full snap-x snap-mandatory overflow-x-auto rounded-xl bg-muted [scrollbar-width:none]"
        aria-roledescription="carousel"
        aria-label={t("photos")}
      >
        {images.map((src, i) => (
          // eslint-disable-next-line @next/next/no-img-element -- store image on the storage host
          <img
            key={src}
            src={src}
            alt={i === 0 ? alt : ""}
            className="size-full shrink-0 snap-start object-cover"
            loading={i === 0 ? "eager" : "lazy"}
            aria-label={t("photoOf", { n: i + 1, total: images.length })}
          />
        ))}
      </div>
      {images.length > 1 ? (
        <div className="flex justify-center gap-1">
          {images.map((src, i) => (
            <button
              key={src}
              type="button"
              onClick={() => go(i)}
              aria-label={t("photoOf", { n: i + 1, total: images.length })}
              aria-current={i === index ? "true" : undefined}
              className="flex size-6 items-center justify-center"
            >
              <span className={`block size-2 rounded-full ${i === index ? "bg-foreground" : "bg-muted-foreground/40"}`} />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
