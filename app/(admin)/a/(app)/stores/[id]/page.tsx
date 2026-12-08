import { ExternalLink, Eye } from "lucide-react";
import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { StoreStatusBadge } from "@/components/admin/store-status-badge";
import { ActionForm } from "@/components/dashboard/catalog/action-form";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { getAdminStore, listAddOns, listPlans } from "@/server/admin/stores";
import { requirePlatformRole } from "@/server/auth/guards";
import { toLocalInput } from "@/server/lib/datetime";
import { localized } from "@/server/lib/localized";
import { sectionPath, storeDisplayHost, storeUrl } from "@/server/routing/urls";
import { changePlanAction, reactivateStoreAction, setAddOnAction, suspendStoreAction } from "../../admin-actions";

export default async function AdminStorePage({ params }: PageProps<"/a/stores/[id]">) {
  const user = await requirePlatformRole("support");
  const isAdmin = user.platformRole === "admin";
  const { id } = await params;
  const store = await getAdminStore(id);
  if (!store) notFound();
  const [t, format, locale, plans, addOns] = await Promise.all([getTranslations("admin"), getFormatter(), getLocale(), listPlans(), listAddOns()]);
  const lang = locale === "en" ? "en" : "ar";
  const when = (d: Date) => format.dateTime(d, { dateStyle: "medium", timeStyle: "short", numberingSystem: "latn" });

  return (
    <section className="flex flex-col gap-4">
      <a href={sectionPath("admin", "/stores")} className="min-h-11 content-center self-start text-sm text-link underline underline-offset-4">
        {t("backToStores")}
      </a>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">{localized(store.nameAr, store.nameEn, lang)}</h1>
        <StoreStatusBadge status={store.status} />
      </div>
      {!isAdmin ? <p className="text-sm text-muted-foreground">{t("readOnlyStores")}</p> : null}
      <a href={sectionPath("admin", `/stores/${store.id}/view/orders`)} className="flex min-h-11 items-center gap-2 self-start rounded-md border bg-card px-4 text-sm font-medium hover:bg-muted">
        <Eye aria-hidden className="size-4" />
        {t("viewAsOwner")}
      </a>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="font-heading text-lg font-bold">{t("profile")}</h2>
          <a href={storeUrl(store.slug)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 self-start text-link underline underline-offset-4">
            <span dir="ltr">{storeDisplayHost(store.slug)}</span>
            <ExternalLink aria-hidden className="size-4" />
          </a>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-muted-foreground">{t("businessType")}</dt>
            <dd>{store.businessType}</dd>
            <dt className="text-muted-foreground">{t("countryCurrency")}</dt>
            <dd>
              {localized(store.country.nameAr, store.country.nameEn, lang)} · {store.currency.code}
            </dd>
            <dt className="text-muted-foreground">{t("createdAt")}</dt>
            <dd>{when(store.createdAt)}</dd>
            {store.approvedAt ? (
              <>
                <dt className="text-muted-foreground">{t("approvedAt")}</dt>
                <dd>{when(store.approvedAt)}</dd>
              </>
            ) : null}
            <dt className="text-muted-foreground">{t("counts")}</dt>
            <dd data-testid="store-counts">{t("storeCountsFull", { products: store._count.products, orders: store._count.orders, week: store.ordersWeek, offers: store._count.offers })}</dd>
            {store.contactPhone || store.whatsappNumber ? (
              <>
                <dt className="text-muted-foreground">{t("contact")}</dt>
                <dd dir="ltr" className="text-start">{store.whatsappNumber ?? store.contactPhone}</dd>
              </>
            ) : null}
          </dl>
          {store.status === "suspended" && store.suspendedReason ? (
            <p className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
              {t("suspendedBecause")}: {store.suspendedReason}
            </p>
          ) : null}
          {isAdmin && store.status === "active" ? (
            <ActionForm action={suspendStoreAction} fields={{ storeId: store.id }} className="flex flex-col gap-2 border-t pt-3" confirmMessage={t("suspendConfirm")}>
              <label htmlFor="suspend-reason" className="text-sm font-medium">
                {t("suspendReason")}
              </label>
              <Textarea id="suspend-reason" name="reason" rows={2} maxLength={500} required minLength={2} />
              <Button type="submit" variant="destructive" className="self-start">
                {t("suspend")}
              </Button>
            </ActionForm>
          ) : null}
          {isAdmin && store.status === "suspended" ? (
            <ActionForm action={reactivateStoreAction} fields={{ storeId: store.id }}>
              <Button type="submit" variant="brand">
                {t("reactivate")}
              </Button>
            </ActionForm>
          ) : null}
        </Card>

        <Card>
          <h2 className="font-heading text-lg font-bold">{t("members")}</h2>
          <ul className="flex flex-col divide-y text-sm">
            {store.members.map((m) => (
              <li key={m.user.id} className="flex flex-col py-2">
                <span className="font-medium">
                  {m.user.name} · {t(`roles.${m.role}`)}
                  {m.user.deactivatedAt ? ` · ${t("deactivated")}` : ""}
                </span>
                <span dir="ltr" className="text-start text-muted-foreground">{m.user.phone ?? m.user.email}</span>
                <span className="text-xs text-muted-foreground">{m.user.lastLoginAt ? t("lastLogin", { date: when(m.user.lastLoginAt) }) : t("neverLoggedIn")}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <h2 className="font-heading text-lg font-bold">{t("planAndAddOns")}</h2>
          {isAdmin ? (
            <ActionForm action={changePlanAction} fields={{ storeId: store.id }} className="flex flex-wrap items-end gap-2">
              <div className="flex flex-1 flex-col gap-1">
                <label htmlFor="plan" className="text-sm font-medium">
                  {t("plan")}
                </label>
                <NativeSelect id="plan" name="planId" defaultValue={store.planId}>
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {localized(p.nameAr, p.nameEn, lang)}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <Button type="submit" variant="outline">
                {t("changePlan")}
              </Button>
            </ActionForm>
          ) : (
            <p className="text-sm">
              {t("plan")}: {localized(store.plan.nameAr, store.plan.nameEn, lang)}
            </p>
          )}
          <p className="text-sm text-muted-foreground">
            {t("effectiveFeatures")}: {store.effective.length > 0 ? store.effective.map((k) => t(`features.${k}`)).join("، ") : "—"}
          </p>
          <ul className="flex flex-col divide-y">
            {addOns.map((a) => {
              const row = store.addOns.find((x) => x.featureKey === a.featureKey);
              const on = Boolean(row?.enabled && (!row.expiresAt || row.expiresAt > new Date()));
              const inPlan = store.plan.features.includes(a.featureKey);
              return (
                <li key={a.featureKey} className="flex flex-col gap-2 py-3" data-testid={`addon-${a.featureKey}`}>
                  <span className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium">{localized(a.nameAr, a.nameEn, lang)}</span>
                    <span className={on ? "text-link" : "text-muted-foreground"}>{inPlan ? t("inPlan") : on ? t("addOnOn") : t("addOnOff")}</span>
                    {on && row?.expiresAt ? <span className="text-xs text-muted-foreground">{t("until", { date: when(row.expiresAt) })}</span> : null}
                  </span>
                  {isAdmin && !inPlan ? (
                    on ? (
                      <ActionForm action={setAddOnAction} fields={{ storeId: store.id, featureKey: a.featureKey, enabled: "0" }}>
                        <Button type="submit" variant="ghost" size="sm">
                          {t("turnOffAddOn")}
                        </Button>
                      </ActionForm>
                    ) : (
                      <ActionForm action={setAddOnAction} fields={{ storeId: store.id, featureKey: a.featureKey, enabled: "1" }} className="flex flex-wrap items-end gap-2">
                        <div className="flex flex-col gap-1">
                          <label htmlFor={`exp-${a.featureKey}`} className="text-xs text-muted-foreground">
                            {t("expiresOptional")}
                          </label>
                          <Input id={`exp-${a.featureKey}`} name="expiresAt" type="datetime-local" min={toLocalInput(new Date())} className="w-auto" />
                        </div>
                        <Button type="submit" variant="outline" size="sm">
                          {t("turnOnAddOn")}
                        </Button>
                      </ActionForm>
                    )
                  ) : null}
                </li>
              );
            })}
          </ul>
        </Card>

        <Card>
          <h2 className="font-heading text-lg font-bold">{t("recentActivity")}</h2>
          {store.activity.length === 0 ? <p className="text-sm text-muted-foreground">—</p> : null}
          <ul className="flex flex-col gap-1 text-sm">
            {store.activity.map((a) => (
              <li key={a.id} className="flex flex-wrap gap-x-2">
                <span className="font-mono text-xs">{a.action}</span>
                <span className="text-muted-foreground">{a.actor?.name ?? t("customerOrSystem")}</span>
                <span className="text-xs text-muted-foreground">{when(a.createdAt)}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </section>
  );
}
