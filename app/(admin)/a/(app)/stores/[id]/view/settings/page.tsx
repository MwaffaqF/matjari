import { requirePlatformRole } from "@/server/auth/guards";
import { getTranslations } from "next-intl/server";
import { StoreView } from "@/components/admin/store-view";
import { Card } from "@/components/ui/card";
import { localized } from "@/server/lib/localized";
import { formatMoney } from "@/server/lib/money";
import { getDeliverySettings } from "@/server/stores/delivery";
import { getStoreSettings } from "@/server/stores/settings";
import { loadStoreView } from "../load";

export default async function ViewSettingsPage({ params }: PageProps<"/a/stores/[id]/view/settings">) {
  const user = await requirePlatformRole("support");
  const { id } = await params;
  const { store, lang } = await loadStoreView(user.id, id, "settings");
  const [t, settings, delivery] = await Promise.all([getTranslations("admin"), getStoreSettings(store.id), getDeliverySettings(store.id)]);
  const cityName = (cityId: string) => {
    const c = delivery.cities.find((x) => x.id === cityId);
    return c ? localized(c.nameAr, c.nameEn, lang) : cityId;
  };
  return (
    <StoreView store={store} tab="settings">
      <Card>
        <h2 className="font-bold">{t("profile")}</h2>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted-foreground">{t("contact")}</dt>
          <dd dir="ltr" className="text-start">{settings.whatsappNumber ?? settings.contactPhone ?? "—"}</dd>
          <dt className="text-muted-foreground">{t("emailLabel")}</dt>
          <dd dir="ltr" className="text-start">{settings.email ?? "—"}</dd>
          <dt className="text-muted-foreground">{t("addressLabel")}</dt>
          <dd>{settings.addressAr ? localized(settings.addressAr, settings.addressEn, lang) : "—"}</dd>
          <dt className="text-muted-foreground">{t("languageLabel")}</dt>
          <dd>{settings.defaultLocale}</dd>
        </dl>
      </Card>
      <Card>
        <h2 className="font-bold">{t("deliveryLabel")}</h2>
        {delivery.methods.length === 0 ? <p className="text-sm text-muted-foreground">—</p> : null}
        <ul className="flex flex-col gap-2 text-sm">
          {delivery.methods.map((m) => (
            <li key={m.id}>
              <span className="font-medium">{localized(m.nameAr, m.nameEn, lang)}</span>
              {m.active ? "" : ` · ${t("inactive")}`}
              {m.cities.length > 0 ? (
                <span className="block text-muted-foreground">{m.cities.map((c) => `${cityName(c.cityId)} (${formatMoney(c.feeMinor, delivery.currency, lang)})`).join("، ")}</span>
              ) : null}
            </li>
          ))}
        </ul>
      </Card>
    </StoreView>
  );
}
