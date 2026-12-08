import { Search } from "lucide-react";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ResetPassword } from "@/components/admin/reset-password";
import { ActionForm } from "@/components/dashboard/catalog/action-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { listAccounts } from "@/server/admin/accounts";
import { requirePlatformRole } from "@/server/auth/guards";
import { localized } from "@/server/lib/localized";
import { sectionPath } from "@/server/routing/urls";
import { resetPasswordAction, setAccountActiveAction } from "../admin-actions";

export default async function AccountsPage({ searchParams }: PageProps<"/a/accounts">) {
  const me = await requirePlatformRole("support");
  const isAdmin = me.platformRole === "admin";
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const [t, format, locale, accounts] = await Promise.all([getTranslations("admin"), getFormatter(), getLocale(), listAccounts({ q })]);
  const lang = locale === "en" ? "en" : "ar";
  const when = (d: Date) => format.dateTime(d, { dateStyle: "medium", timeStyle: "short", numberingSystem: "latn" });

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">{t("accounts")}</h1>
      <form method="get" className="flex gap-2 rounded-xl border bg-card p-3">
        <div className="relative flex-1">
          <Search aria-hidden className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input name="q" defaultValue={q} placeholder={t("searchAccounts")} aria-label={t("searchAccounts")} className="ps-9" />
        </div>
        <Button type="submit" variant="outline">
          {t("filter")}
        </Button>
      </form>
      <ul className="flex flex-col gap-2">
        {accounts.map((a) => {
          // Support resets merchant accounts; admins also support accounts. Admin accounts are never changed here.
          const canReset = a.id !== me.id && a.platformRole !== "admin" && (a.platformRole === "none" || isAdmin);
          const canToggle = isAdmin && a.id !== me.id && a.platformRole !== "admin";
          return (
            <li key={a.id} className="flex flex-col gap-2 rounded-xl border bg-card p-3 sm:flex-row sm:items-start" data-testid="account-row">
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{a.name}</span>
                  {a.platformRole !== "none" ? <span className="rounded-full bg-badge px-2 text-xs text-badge-foreground">{t(`platformRoles.${a.platformRole}`)}</span> : null}
                  {a.deactivatedAt ? <span className="rounded-full bg-destructive/10 px-2 text-xs text-destructive">{t("deactivated")}</span> : null}
                </span>
                <span dir="ltr" className="self-start text-sm text-muted-foreground">{a.phone ?? a.email}</span>
                {a.memberships.length > 0 ? (
                  <span className="text-sm">
                    {a.memberships.map((m, i) => (
                      <span key={m.store.id}>
                        {i > 0 ? "، " : ""}
                        <a href={sectionPath("admin", `/stores/${m.store.id}`)} className="text-link underline underline-offset-4">
                          {localized(m.store.nameAr, m.store.nameEn, lang)}
                        </a>{" "}
                        ({t(`roles.${m.role}`)})
                      </span>
                    ))}
                  </span>
                ) : null}
                <span className="text-xs text-muted-foreground">{a.lastLoginAt ? t("lastLogin", { date: when(a.lastLoginAt) }) : t("neverLoggedIn")}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {canReset ? <ResetPassword userId={a.id} name={a.name} action={resetPasswordAction} /> : null}
                {canToggle ? (
                  <ActionForm action={setAccountActiveAction} fields={{ userId: a.id, active: a.deactivatedAt ? "1" : "0" }} confirmMessage={a.deactivatedAt ? undefined : t("deactivateConfirm", { name: a.name })}>
                    <Button type="submit" variant={a.deactivatedAt ? "outline" : "ghost"} size="sm" className={a.deactivatedAt ? "" : "text-destructive"}>
                      {a.deactivatedAt ? t("reactivateAccount") : t("deactivateAccount")}
                    </Button>
                  </ActionForm>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
