import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { StorageCheck } from "@/components/admin/storage-check";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getPlatformOverview } from "@/server/admin/stores";
import { requirePlatformRole } from "@/server/auth/guards";
import { localized } from "@/server/lib/localized";
import { sectionPath } from "@/server/routing/urls";
import { checkStorageAction } from "../actions";

export default async function AdminOverview() {
  const admin = await requirePlatformRole("support");
  const [t, format, locale, o] = await Promise.all([getTranslations("admin"), getFormatter(), getLocale(), getPlatformOverview()]);
  const lang = locale === "en" ? "en" : "ar";
  const stat = (label: string, value: number, testId?: string, href?: string) => (
    <Card>
      <span className="text-sm text-muted-foreground">{label}</span>
      <span data-testid={testId} className="font-heading text-3xl font-bold tabular-nums">
        {value}
      </span>
      {href ? (
        <Link href={href} className={buttonVariants({ variant: "outline", size: "sm" })}>
          {t("view")}
        </Link>
      ) : null}
    </Card>
  );
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">{t("overview")}</h1>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {stat(t("pendingCount"), o.counts.pending, "pending-count", sectionPath("admin", "/requests"))}
        {stat(t("activeStores"), o.counts.active, "active-count", sectionPath("admin", "/stores?status=active"))}
        {stat(t("suspendedStores"), o.counts.suspended, undefined, sectionPath("admin", "/stores?status=suspended"))}
        {stat(t("newThisWeek"), o.newThisWeek)}
        {stat(t("ordersToday"), o.ordersToday, "orders-today")}
        {stat(t("ordersWeek"), o.ordersWeek)}
      </div>
      <Card>
        <h2 className="font-heading text-lg font-bold">{t("quietStores")}</h2>
        <p className="text-sm text-muted-foreground">{t("quietStoresHint")}</p>
        {o.quiet.length === 0 ? <p className="text-sm">—</p> : null}
        <ul className="flex flex-col gap-1 text-sm">
          {o.quiet.map((s) => (
            <li key={s.id}>
              <a href={sectionPath("admin", `/stores/${s.id}`)} className="text-link underline underline-offset-4">
                {localized(s.nameAr, s.nameEn, lang)}
              </a>{" "}
              <span className="text-xs text-muted-foreground">{s.approvedAt ? format.dateTime(s.approvedAt, { dateStyle: "medium", numberingSystem: "latn" }) : ""}</span>
            </li>
          ))}
        </ul>
      </Card>
      {admin.platformRole === "admin" ? (
        <Card className="max-w-sm">
          <span className="font-medium">{t("storageCheck")}</span>
          <span className="text-sm text-muted-foreground">{t("storageCheckHint")}</span>
          <StorageCheck action={checkStorageAction} />
        </Card>
      ) : null}
    </section>
  );
}
