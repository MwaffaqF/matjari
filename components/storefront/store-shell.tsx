import type { CSSProperties, ReactNode } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import { LogoMark } from "@/components/brand/logo-mark";
import { CartButton, CartProvider } from "@/components/storefront/cart";
import { LocaleSwitch } from "@/components/locale-switch";
import { ThemeToggle } from "@/components/theme-toggle";
import { localized } from "@/server/lib/localized";
import type { PublicStore } from "@/server/stores/lookup";

/**
 * The store's tinted neutrals replace the site's own for everything inside the storefront
 * (page, cards, muted areas, borders, text), in light and dark mode.
 */
const SURFACE_CLASSES = [
  "[--background:var(--sf-page-light)] dark:[--background:var(--sf-page-dark)]",
  "[--card:var(--sf-card-light)] dark:[--card:var(--sf-card-dark)]",
  "[--muted:var(--sf-muted-light)] dark:[--muted:var(--sf-muted-dark)]",
  "[--border:var(--sf-border-light)] dark:[--border:var(--sf-border-dark)]",
  "[--input:var(--sf-input-light)] dark:[--input:var(--sf-input-dark)]",
  "[--foreground:var(--sf-foreground-light)] dark:[--foreground:var(--sf-foreground-dark)]",
  "[--card-foreground:var(--sf-foreground-light)] dark:[--card-foreground:var(--sf-foreground-dark)]",
  "[--muted-foreground:var(--sf-mutedForeground-light)] dark:[--muted-foreground:var(--sf-mutedForeground-dark)]",
].join(" ");

/** Storefront frame in the store's own colours: brand header (cover or colour band), content, footer. */
export async function StoreShell({
  store,
  homeHref,
  infoHref,
  showBranding,
  children,
}: {
  store: PublicStore;
  homeHref: string;
  infoHref: string | null;
  showBranding: boolean;
  children: ReactNode;
}) {
  const [t, locale] = await Promise.all([getTranslations("storefront"), getLocale()]);
  const lang = locale === "en" ? "en" : "ar";
  const name = localized(store.nameAr, store.nameEn, lang);
  const description = store.descriptionAr ? localized(store.descriptionAr, store.descriptionEn, lang) : null;
  const vars = {
    "--store-brand": store.palette.light.brand,
    "--store-on-brand": store.palette.light.onBrand,
    "--store-brand-dark": store.palette.dark.brand,
    "--store-on-brand-dark": store.palette.dark.onBrand,
    "--store-header": store.palette.light.header,
    "--store-on-header": store.palette.light.onHeader,
    "--store-header-dark": store.palette.dark.header,
    "--store-on-header-dark": store.palette.dark.onHeader,
    "--store-accent": store.palette.light.accent,
    "--store-on-accent": store.palette.light.onAccent,
    "--store-accent-dark": store.palette.dark.accent,
    "--store-on-accent-dark": store.palette.dark.onAccent,
    ...Object.fromEntries(
      (["light", "dark"] as const).flatMap((mode) =>
        Object.entries(store.palette.surfaces[mode]).map(([k, v]) => [`--sf-${k}-${mode}`, v]),
      ),
    ),
  } as CSSProperties;

  return (
    <CartProvider slug={store.slug}>
    <div className={`flex min-h-dvh flex-col bg-background text-foreground ${SURFACE_CLASSES}`} style={vars}>
      <header className="bg-[var(--store-header)] text-[var(--store-on-header)] dark:bg-[var(--store-header-dark)] dark:text-[var(--store-on-header-dark)]">
        {store.coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- store-uploaded image on the storage host
          <img src={store.coverUrl} alt="" className="h-36 w-full object-cover sm:h-48" />
        ) : null}
        <div className="mx-auto flex w-full max-w-4xl items-center gap-3 px-4 py-4">
          <a href={homeHref} className="flex min-w-0 flex-1 items-center gap-3">
            {store.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- store-uploaded image on the storage host
              <img src={store.logoUrl} alt="" className="size-12 shrink-0 rounded-xl bg-white object-cover" />
            ) : (
              <span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-black/15 text-xl font-bold">
                {Array.from(name)[0]}
              </span>
            )}
            <span className="flex min-w-0 flex-col">
              <h1 className="truncate font-heading text-xl font-bold">{name}</h1>
              {description ? <span className="line-clamp-1 text-sm opacity-90">{description}</span> : null}
            </span>
          </a>
          <div className="flex shrink-0 items-center gap-2 text-foreground">
            <CartButton href={`${homeHref}/checkout`} />
            <LocaleSwitch />
            <ThemeToggle />
          </div>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col px-4 py-6">{children}</main>
      <footer className="flex flex-col items-center gap-2 border-t bg-card px-4 py-4 text-sm text-muted-foreground">
        {infoHref ? (
          <a href={infoHref} className="min-h-11 content-center font-medium text-foreground underline underline-offset-4">
            {t("about")}
          </a>
        ) : null}
        {showBranding ? (
          <span className="flex items-center gap-2">
            <LogoMark className="size-5" />
            {t("poweredBy")}
          </span>
        ) : null}
      </footer>
    </div>
    </CartProvider>
  );
}
