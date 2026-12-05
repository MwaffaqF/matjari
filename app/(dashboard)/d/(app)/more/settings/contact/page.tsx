import { getTranslations } from "next-intl/server";
import { ContactForm } from "@/components/dashboard/settings/contact-form";
import { SettingsBack } from "@/components/dashboard/settings/settings-back";
import { requireStoreAccess } from "@/server/auth/guards";
import { getStoreSettings } from "@/server/stores/settings";
import { saveContactAction } from "../actions";

export default async function ContactSettingsPage() {
  const { store } = await requireStoreAccess({ roles: ["owner"] });
  const [t, s] = await Promise.all([getTranslations("settings"), getStoreSettings(store.id)]);
  return (
    <section className="flex flex-col gap-4">
      <SettingsBack />
      <h1 className="font-heading text-2xl font-bold">{t("contact")}</h1>
      <ContactForm
        action={saveContactAction}
        values={{
          contactPhone: s.contactPhone ?? "",
          whatsappNumber: s.whatsappNumber ?? "",
          email: s.email ?? "",
          addressAr: s.addressAr ?? "",
          addressEn: s.addressEn ?? "",
          mapUrl: s.mapUrl ?? "",
          socialLinks: s.socialLinks,
          services: s.services,
        }}
      />
    </section>
  );
}
