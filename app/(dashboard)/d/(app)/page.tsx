import { ExternalLink } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { ShareCard } from "@/components/dashboard/share-card";
import { Card } from "@/components/ui/card";
import { requireStoreAccess } from "@/server/auth/guards";
import { localized } from "@/server/lib/localized";
import { sectionPath, sectionUrl, storeDisplayHost, storeUrl } from "@/server/routing/urls";
import { CHECKLIST_LINKS, getSetupChecklist } from "@/server/stores/checklist";
import { countNewOrders } from "@/server/orders/manage";
import { CircleCheck, Circle } from "lucide-react";

export default async function DashboardHome() {
  const { store, user, member } = await requireStoreAccess();
  const [t, locale, checklist, newOrders] = await Promise.all([getTranslations("dashboard"), getLocale(), getSetupChecklist(store.id), countNewOrders(store.id)]);
  const doneCount = checklist.filter((c) => c.done).length;
  return (
    <section className="flex flex-col gap-4">
      <h1 className="font-heading text-2xl font-bold">{localized(store.nameAr, store.nameEn, locale === "en" ? "en" : "ar")}</h1>
      <p className="text-muted-foreground">{t("welcome", { name: user.name })}</p>
      {newOrders > 0 ? (
        <a href={sectionPath("dashboard", "/orders")} className="flex min-h-14 items-center justify-between gap-2 rounded-xl bg-accent px-4 font-medium text-accent-foreground">
          <span>{t("newOrdersCard", { count: newOrders })}</span>
          <span aria-hidden>{locale === "en" ? "→" : "←"}</span>
        </a>
      ) : null}
      {member.role === "owner" && doneCount < checklist.length ? (
        <Card>
          <div className="flex items-center justify-between gap-2">
            <span className="font-heading text-lg font-bold">{t("checklistTitle")}</span>
            <span className="text-sm text-muted-foreground">{t("checklistProgress", { done: doneCount, total: checklist.length })}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={checklist.length} aria-valuenow={doneCount} aria-label={t("checklistTitle")}>
            <div className="h-full rounded-full bg-accent" style={{ width: `${(doneCount / checklist.length) * 100}%` }} />
          </div>
          <ul className="flex flex-col">
            {checklist.map(({ step, done }) => (
              <li key={step}>
                <a href={sectionPath("dashboard", CHECKLIST_LINKS[step])} className="flex min-h-11 items-center gap-3 rounded-md px-1 hover:bg-muted">
                  {done ? <CircleCheck aria-hidden className="size-5 text-link" /> : <Circle aria-hidden className="size-5 text-muted-foreground" />}
                  <span className={done ? "text-muted-foreground line-through" : ""}>{t(`checklist.${step}`)}</span>
                </a>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      <Card className="border-transparent bg-primary text-primary-foreground">
        <span className="text-sm text-primary-foreground/85">{t("storeLink")}</span>
        <a
          href={storeUrl(store.slug)}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-11 items-center justify-between gap-2 self-start rounded-full bg-accent px-4 font-medium text-accent-foreground hover:bg-accent/85"
        >
          <span dir="ltr">{storeDisplayHost(store.slug)}</span>
          <ExternalLink aria-hidden className="size-4" />
        </a>
      </Card>
      <Card>
        <span className="font-medium">{t("bookmarkTitle")}</span>
        <span className="text-sm text-muted-foreground">{t("bookmarkBody")}</span>
        <span dir="ltr" className="self-start break-all font-mono text-sm">{sectionUrl("dashboard", "/")}</span>
      </Card>
      <ShareCard url={storeUrl(store.slug)} storeName={localized(store.nameAr, store.nameEn, locale === "en" ? "en" : "ar")} />
    </section>
  );
}
