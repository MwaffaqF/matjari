import { getLocale, getTranslations } from "next-intl/server";
import { DeliveryEditor, type DeliveryMethodView } from "@/components/dashboard/settings/delivery-editor";
import { SettingsBack } from "@/components/dashboard/settings/settings-back";
import { requireStoreAccess } from "@/server/auth/guards";
import { localized } from "@/server/lib/localized";
import { DELIVERY_TYPES, getDeliverySettings } from "@/server/stores/delivery";
import { saveDeliveryAction } from "../actions";

function feeText(minor: number, decimals: number): string {
  return decimals === 0 ? String(minor) : (minor / 10 ** decimals).toFixed(decimals);
}

export default async function DeliverySettingsPage() {
  const { store } = await requireStoreAccess({ roles: ["owner"] });
  const [t, locale, data] = await Promise.all([getTranslations("settings"), getLocale(), getDeliverySettings(store.id)]);
  const lang = locale === "en" ? "en" : "ar";
  const methods: DeliveryMethodView[] = DELIVERY_TYPES.map((type) => {
    const m = data.methods.find((x) => x.type === type);
    return {
      id: m?.id,
      type,
      nameAr: m?.nameAr ?? t(`deliveryTypes.${type}`),
      nameEn: m?.nameEn ?? "",
      active: m?.active ?? false,
      fees: Object.fromEntries((m?.cities ?? []).map((c) => [c.cityId, feeText(c.feeMinor, data.currency.decimals)])),
    };
  });
  return (
    <section className="flex flex-col gap-4">
      <SettingsBack />
      <h1 className="font-heading text-2xl font-bold">{t("delivery")}</h1>
      <DeliveryEditor
        action={saveDeliveryAction}
        methods={methods}
        cities={data.cities.map((c) => ({ id: c.id, name: localized(c.nameAr, c.nameEn, lang) }))}
        currencySymbol={lang === "ar" ? data.currency.symbolAr : data.currency.symbolEn}
      />
    </section>
  );
}
