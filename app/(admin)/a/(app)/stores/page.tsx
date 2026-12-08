import { Search } from "lucide-react";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { StoreStatusBadge } from "@/components/admin/store-status-badge";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { listStores, STORE_STATUSES } from "@/server/admin/stores";
import { requirePlatformRole } from "@/server/auth/guards";
import { localized } from "@/server/lib/localized";
import { sectionPath, storeDisplayHost } from "@/server/routing/urls";

export default async function AdminStoresPage({ searchParams }: PageProps<"/a/stores">) {
  await requirePlatformRole("support");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const status = (STORE_STATUSES as readonly string[]).includes(String(sp.status)) ? (sp.status as (typeof STORE_STATUSES)[number]) : undefined;
  const [t, format, locale, stores] = await Promise.all([getTranslations("admin"), getFormatter(), getLocale(), listStores({ q, status })]);
  const lang = locale === "en" ? "en" : "ar";

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">{t("stores")}</h1>
      <form method="get" className="flex flex-col gap-2 rounded-xl border bg-card p-3 sm:flex-row">
        <div className="relative flex-1">
          <Search aria-hidden className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input name="q" defaultValue={q} placeholder={t("searchStores")} aria-label={t("searchStores")} className="ps-9" />
        </div>
        <NativeSelect name="status" defaultValue={status ?? ""} aria-label={t("statusFilter")}>
          <option value="">{t("allStatuses")}</option>
          {STORE_STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(`storeStatus.${s}`)}
            </option>
          ))}
        </NativeSelect>
        <Button type="submit" variant="outline">
          {t("filter")}
        </Button>
      </form>
      {stores.length === 0 ? (
        <p className="py-8 text-center text-muted-foreground">{t("noStores")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {stores.map((s) => (
            <li key={s.id}>
              <a href={sectionPath("admin", `/stores/${s.id}`)} className="flex flex-col gap-1 rounded-xl border bg-card p-3 hover:bg-muted">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{localized(s.nameAr, s.nameEn, lang)}</span>
                  <StoreStatusBadge status={s.status} />
                  <span className="text-xs text-muted-foreground">{localized(s.plan.nameAr, s.plan.nameEn, lang)}</span>
                </span>
                <span dir="ltr" className="self-start text-sm text-muted-foreground">{storeDisplayHost(s.slug)}</span>
                <span className="text-xs text-muted-foreground">
                  {s.owner ? `${s.owner.name} · ` : ""}
                  {t("storeCounts", { products: s.productCount, orders: s.orderCount })} · {format.dateTime(s.createdAt, { dateStyle: "medium", numberingSystem: "latn" })}
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
