import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ProductBuy } from "@/components/storefront/product-buy";
import { ProductGallery } from "@/components/storefront/product-gallery";
import { StoreShell } from "@/components/storefront/store-shell";
import { localized } from "@/server/lib/localized";
import { getStorefrontProduct } from "@/server/shop/catalog";
import { getPublicStore } from "@/server/stores/lookup";
import { loadActiveStore } from "../../store-page";

export async function generateMetadata({ params }: PageProps<"/s/[slug]/p/[id]">): Promise<Metadata> {
  const { slug, id } = await params;
  const lookup = await getPublicStore(slug);
  if (lookup.state !== "active") return {};
  const p = await getStorefrontProduct(lookup.store.id, id);
  return p ? { title: `${p.nameAr} · ${lookup.store.nameAr}` } : {};
}

export default async function ProductPage({ params }: PageProps<"/s/[slug]/p/[id]">) {
  const { slug, id } = await params;
  const { store, home, shell, currency, lang } = await loadActiveStore(slug);
  const product = await getStorefrontProduct(store.id, id);
  if (!product) notFound();
  const t = await getTranslations("shop");
  const name = localized(product.nameAr, product.nameEn, lang);
  const description = product.descriptionAr ? localized(product.descriptionAr, product.descriptionEn, lang) : null;
  const label = (l: { ar: string; en: string | null }) => (lang === "en" && l.en ? l.en : l.ar);

  return (
    <StoreShell {...shell}>
      <a href={home} className="mb-3 min-h-11 content-center self-start text-sm underline underline-offset-4">
        {t("backToProducts")}
      </a>
      <div className="grid gap-6 md:grid-cols-2">
        <ProductGallery images={product.images} alt={name} />
        <div className="flex flex-col gap-4">
          <h2 className="font-heading text-2xl font-bold">{name}</h2>
          <ProductBuy
            productId={product.id}
            priceMinor={product.priceMinor}
            compareAtMinor={product.compareAtMinor}
            axes={product.axes}
            variants={product.variants}
            inStock={product.inStock}
            currency={{ decimals: currency.decimals, symbolAr: currency.symbolAr, symbolEn: currency.symbolEn, symbolPosition: currency.symbolPosition }}
            lang={lang}
            checkoutHref={`${home}/checkout`}
            offer={product.offer}
          />
          {description ? <p className="whitespace-pre-line text-muted-foreground">{description}</p> : null}
          {product.specs.length > 0 ? (
            <section className="flex flex-col gap-2">
              <h3 className="font-medium">{t("specifications")}</h3>
              <dl className="divide-y rounded-lg border bg-card text-sm">
                {product.specs.map((s, i) => (
                  <div key={i} className="flex justify-between gap-4 p-3">
                    <dt className="text-muted-foreground">{label(s.label)}</dt>
                    <dd className="text-end">{s.value.map(label).join("، ")}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ) : null}
        </div>
      </div>
    </StoreShell>
  );
}
