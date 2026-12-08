import { getTranslations } from "next-intl/server";
import { TextField } from "@/components/admin/fields";
import { ActionForm } from "@/components/dashboard/catalog/action-form";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { requirePlatformRole } from "@/server/auth/guards";
import { sectionPath } from "@/server/routing/urls";
import { getPlatformSetting } from "@/server/settings/settings";
import { saveSupportWhatsappAction } from "./actions";

const SECTIONS = ["plans", "product-types", "locations", "currencies"] as const;

/** Platform settings hub: admins only. */
export default async function PlatformSettingsPage() {
  await requirePlatformRole("admin");
  const [t, whatsapp] = await Promise.all([getTranslations("admin"), getPlatformSetting("supportWhatsapp")]);
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">{t("settings")}</h1>
      <div className="grid gap-3 sm:grid-cols-2">
        {SECTIONS.map((s) => (
          <a key={s} href={sectionPath("admin", `/settings/${s}`)} className="flex flex-col gap-1 rounded-xl border bg-card p-4 hover:bg-muted">
            <span className="font-medium">{t(`settingsSections.${s}.title`)}</span>
            <span className="text-sm text-muted-foreground">{t(`settingsSections.${s}.body`)}</span>
          </a>
        ))}
      </div>
      <Card className="max-w-md">
        <h2 className="font-heading text-lg font-bold">{t("supportWhatsapp")}</h2>
        <p className="text-sm text-muted-foreground">{t("supportWhatsappHint")}</p>
        <ActionForm action={saveSupportWhatsappAction} fields={{}} successMessage={t("savedShort")} className="flex flex-col gap-2">
          <TextField id="supportWhatsapp" name="supportWhatsapp" label={t("supportWhatsapp")} defaultValue={typeof whatsapp === "string" ? whatsapp : ""} dir="ltr" type="tel" />
          <Button type="submit" variant="outline" className="self-start">
            {t("save")}
          </Button>
        </ActionForm>
      </Card>
    </section>
  );
}
