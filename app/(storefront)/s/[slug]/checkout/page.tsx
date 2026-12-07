import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Checkout } from "@/components/storefront/checkout";
import { StoreShell } from "@/components/storefront/store-shell";
import { getCheckoutOptions } from "@/server/shop/orders";
import { loadActiveStore } from "../store-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("shop");
  return { title: t("checkoutTitle"), robots: { index: false } };
}

export default async function CheckoutPage({ params }: PageProps<"/s/[slug]/checkout">) {
  const { slug } = await params;
  const { store, home, shell, currency, lang } = await loadActiveStore(slug);
  const { methods, cities } = await getCheckoutOptions(store.id);
  return (
    <StoreShell {...shell}>
      <Checkout
        slug={store.slug}
        home={home}
        methods={methods}
        cities={cities}
        currency={{ decimals: currency.decimals, symbolAr: currency.symbolAr, symbolEn: currency.symbolEn, symbolPosition: currency.symbolPosition }}
        lang={lang}
      />
    </StoreShell>
  );
}
