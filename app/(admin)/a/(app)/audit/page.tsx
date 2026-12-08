import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { listAuditActions, listAuditLog } from "@/server/admin/audit";
import { requirePlatformRole } from "@/server/auth/guards";
import { localized } from "@/server/lib/localized";
import { sectionPath } from "@/server/routing/urls";

const json = (v: unknown) => (v === null || v === undefined ? null : JSON.stringify(v, null, 2));

/** Audit log: admins only. */
export default async function AuditPage({ searchParams }: PageProps<"/a/audit">) {
  await requirePlatformRole("admin");
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const filter = { store: one("store"), user: one("user"), action: one("action"), from: one("from"), to: one("to"), cursor: one("cursor") };
  const [t, format, locale, { rows, nextCursor }, actions] = await Promise.all([getTranslations("admin"), getFormatter(), getLocale(), listAuditLog(filter), listAuditActions()]);
  const lang = locale === "en" ? "en" : "ar";
  const next = new URLSearchParams(Object.entries({ ...filter, cursor: nextCursor ?? "" }).filter(([, v]) => v));

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">{t("audit")}</h1>
      <form method="get" className="grid gap-2 rounded-xl border bg-card p-3 sm:grid-cols-3">
        <Input name="store" defaultValue={filter.store} placeholder={t("auditStore")} aria-label={t("auditStore")} dir="ltr" />
        <Input name="user" defaultValue={filter.user} placeholder={t("auditUser")} aria-label={t("auditUser")} dir="ltr" />
        <NativeSelect name="action" defaultValue={filter.action} aria-label={t("auditAction")}>
          <option value="">{t("auditAllActions")}</option>
          {actions.map((a) => (
            <option key={a} value={a}>
              {a.endsWith(".") ? `${a}*` : a}
            </option>
          ))}
        </NativeSelect>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          {t("auditFrom")}
          <Input name="from" type="datetime-local" defaultValue={filter.from} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          {t("auditTo")}
          <Input name="to" type="datetime-local" defaultValue={filter.to} />
        </label>
        <Button type="submit" variant="outline" className="self-end">
          {t("filter")}
        </Button>
      </form>
      {rows.length === 0 ? <p className="py-6 text-center text-muted-foreground">{t("auditEmpty")}</p> : null}
      <ul className="flex flex-col gap-2" data-testid="audit-list">
        {rows.map((r) => {
          const before = json(r.before);
          const after = json(r.after);
          return (
            <li key={r.id} className="flex flex-col gap-1 rounded-xl border bg-card p-3 text-sm">
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-mono font-medium" dir="ltr">{r.action}</span>
                <span className="text-muted-foreground">{format.dateTime(r.createdAt, { dateStyle: "medium", timeStyle: "medium", numberingSystem: "latn" })}</span>
              </span>
              <span className="text-muted-foreground">
                {r.actor ? `${r.actor.name} (${r.actor.email ?? r.actor.phone ?? r.actor.id})` : t("customerOrSystem")}
                {r.store ? (
                  <>
                    {" · "}
                    <a href={sectionPath("admin", `/stores/${r.store.id}`)} className="text-link underline underline-offset-4">
                      {localized(r.store.nameAr, r.store.nameEn, lang)}
                    </a>
                  </>
                ) : null}
                {r.targetId ? <span dir="ltr"> · {r.targetType}:{r.targetId}</span> : null}
              </span>
              {before || after ? (
                <details>
                  <summary className="min-h-11 cursor-pointer content-center text-link">{t("auditDetails")}</summary>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {before ? <pre dir="ltr" className="overflow-x-auto rounded-md bg-muted p-2 text-xs">{before}</pre> : null}
                    {after ? <pre dir="ltr" className="overflow-x-auto rounded-md bg-muted p-2 text-xs">{after}</pre> : null}
                  </div>
                </details>
              ) : null}
            </li>
          );
        })}
      </ul>
      {nextCursor ? (
        <a href={`${sectionPath("admin", "/audit")}?${next.toString()}`} className="min-h-11 content-center self-center text-link underline underline-offset-4">
          {t("auditMore")}
        </a>
      ) : null}
    </section>
  );
}
