import { requirePlatformRole } from "@/server/auth/guards";
import { getTranslations } from "next-intl/server";
import { StoreView } from "@/components/admin/store-view";
import { offerBadgeText } from "@/components/storefront/offer-badge";
import { formatDateTime } from "@/server/lib/datetime";
import { localized } from "@/server/lib/localized";
import { listOffers } from "@/server/offers/offers";
import { loadStoreView } from "../load";

export default async function ViewOffersPage({ params }: PageProps<"/a/stores/[id]/view/offers">) {
  const user = await requirePlatformRole("support");
  const { id } = await params;
  const { store, lang } = await loadStoreView(user.id, id, "offers");
  const [t, offers] = await Promise.all([getTranslations("offers"), listOffers(store.id)]);
  return (
    <StoreView store={store} tab="offers">
      {offers.length === 0 ? <p className="py-6 text-center text-muted-foreground">{t("emptyTitle")}</p> : null}
      <ul className="flex flex-col divide-y rounded-xl border bg-card">
        {offers.map((o) => (
          <li key={o.id} className="flex flex-wrap items-center gap-2 p-3 text-sm">
            <span className="font-medium">{localized(o.nameAr, o.nameEn, lang)}</span>
            <span dir="ltr" className="font-bold">{offerBadgeText(o, store.currency, lang)}</span>
            <span className="text-muted-foreground">{t(`status.${o.status}`)}</span>
            <span className="text-xs text-muted-foreground">{formatDateTime(o.startsAt, lang)}{o.endsAt ? ` – ${formatDateTime(o.endsAt, lang)}` : ""}</span>
          </li>
        ))}
      </ul>
    </StoreView>
  );
}
