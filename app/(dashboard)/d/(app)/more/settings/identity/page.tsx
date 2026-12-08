import { getTranslations } from "next-intl/server";
import { IdentityForm } from "@/components/dashboard/settings/identity-form";
import { SettingsBack } from "@/components/dashboard/settings/settings-back";
import { requireStoreAccess } from "@/server/auth/guards";
import { getStoreSettings } from "@/server/stores/settings";
import { saveIdentityAction } from "../actions";

export default async function IdentitySettingsPage() {
  const { store } = await requireStoreAccess({ roles: ["owner"] });
  const [t, s] = await Promise.all([getTranslations("settings"), getStoreSettings(store.id)]);
  return (
    <section className="flex flex-col gap-4">
      <SettingsBack />
      <h1 className="font-heading text-2xl font-bold">{t("identity")}</h1>
      <IdentityForm
        action={saveIdentityAction}
        values={{
          nameAr: s.nameAr,
          nameEn: s.nameEn ?? "",
          descriptionAr: s.descriptionAr ?? "",
          descriptionEn: s.descriptionEn ?? "",
          primaryColor: s.primaryColor,
          accentColor: s.accentColor,
          defaultLocale: s.defaultLocale === "en" ? "en" : "ar",
          logoUrl: s.logoUrl,
          coverUrl: s.coverUrl,
        }}
      />
    </section>
  );
}
