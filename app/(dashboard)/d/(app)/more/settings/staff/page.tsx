import { getLocale, getTranslations } from "next-intl/server";
import { SettingsBack } from "@/components/dashboard/settings/settings-back";
import { StaffManager } from "@/components/dashboard/settings/staff-manager";
import { requireStoreAccess } from "@/server/auth/guards";
import { localized } from "@/server/lib/localized";
import { sectionUrl } from "@/server/routing/urls";
import { listStaff } from "@/server/stores/staff";
import { addStaffAction, removeStaffAction } from "../actions";

export default async function StaffSettingsPage() {
  const { store } = await requireStoreAccess({ roles: ["owner"] });
  const [t, locale, { members, limit }] = await Promise.all([getTranslations("settings"), getLocale(), listStaff(store.id)]);
  return (
    <section className="flex flex-col gap-4">
      <SettingsBack />
      <h1 className="font-heading text-2xl font-bold">{t("staff")}</h1>
      <StaffManager
        rows={members.map((m) => ({
          userId: m.userId,
          role: m.role,
          name: m.name,
          contact: m.phone ?? m.email ?? "",
          pendingFirstLogin: m.mustChangePassword,
        }))}
        limit={limit}
        storeName={localized(store.nameAr, store.nameEn, locale === "en" ? "en" : "ar")}
        loginUrl={sectionUrl("dashboard", "/login")}
        addAction={addStaffAction}
        removeAction={removeStaffAction}
      />
    </section>
  );
}
