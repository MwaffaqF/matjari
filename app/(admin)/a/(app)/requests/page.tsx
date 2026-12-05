import { Inbox } from "lucide-react";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { RequestActions } from "@/components/admin/request-actions";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requirePlatformRole } from "@/server/auth/guards";
import { localized } from "@/server/lib/localized";
import { listProductTypes } from "@/server/reference/reference";
import { listPendingRequests } from "@/server/stores/requests";
import { approveRequestAction, rejectRequestAction } from "../../actions";
import { storeDisplayHost } from "@/server/routing/urls";

export default async function RequestsPage() {
  const user = await requirePlatformRole("support");
  const isAdmin = user.platformRole === "admin";
  const [t, tRequest, format, locale, requests, productTypes] = await Promise.all([
    getTranslations("admin"),
    getTranslations("request"),
    getFormatter(),
    getLocale(),
    listPendingRequests(),
    listProductTypes(),
  ]);
  const lang = locale === "en" ? "en" : "ar";

  const rows = requests.map((r) => {
    const type = productTypes.find((p) => p.key === r.businessType);
    return {
      id: r.id,
      storeName: localized(r.nameAr, r.nameEn, lang),
      storeNameAlt: lang === "ar" ? r.nameEn : null,
      ownerName: r.owner.name,
      contact: r.owner.phone ?? r.owner.email ?? "",
      link: storeDisplayHost(r.slug),
      businessType: type ? localized(type.nameAr, type.nameEn, lang) : r.businessType === "other" ? tRequest("businessOther") : r.businessType,
      note: r.requestNote,
      submittedAt: format.dateTime(r.createdAt, { dateStyle: "medium", timeStyle: "short", numberingSystem: "latn" }),
    };
  });

  const actions = (row: (typeof rows)[number], idPrefix: string): ReactNode =>
    isAdmin ? (
      <RequestActions
        storeId={row.id}
        storeName={row.storeName}
        idPrefix={idPrefix}
        approve={approveRequestAction}
        reject={rejectRequestAction}
      />
    ) : null;

  const ltr = (value: string) => <span dir="ltr">{value}</span>;

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">{t("requests")}</h1>
      {!isAdmin ? <p className="text-sm text-muted-foreground">{t("readOnly")}</p> : null}

      {rows.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed bg-card p-8 text-center">
          <Inbox aria-hidden className="size-8 text-muted-foreground" />
          <p className="text-lg font-medium">{t("empty")}</p>
        </div>
      ) : (
        <>
          {/* Phones: one card per request, kept as table rows for assistive technology. */}
          <div role="table" aria-label={t("requests")} className="flex flex-col gap-3 md:hidden">
            <div role="rowgroup" className="flex flex-col gap-3">
              {rows.map((row) => (
                <div role="row" key={row.id} className="flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-sm dark:shadow-none">
                  <div role="cell" className="flex flex-col">
                    <span className="text-lg font-bold">{row.storeName}</span>
                    {row.storeNameAlt ? <span className="text-sm text-muted-foreground">{row.storeNameAlt}</span> : null}
                    <span className="self-start text-sm">{ltr(row.link)}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                    <CardCell label={t("owner")}>{row.ownerName}</CardCell>
                    <CardCell label={t("contact")}>{ltr(row.contact)}</CardCell>
                    <CardCell label={t("businessType")}>{row.businessType}</CardCell>
                    <CardCell label={t("submittedAt")}>{row.submittedAt}</CardCell>
                    {row.note ? (
                      <CardCell label={t("note")} wide>
                        {row.note}
                      </CardCell>
                    ) : null}
                  </div>
                  {isAdmin ? <div role="cell">{actions(row, "card")}</div> : null}
                </div>
              ))}
            </div>
          </div>

          {/* 768px and wider: a regular table. */}
          <div className="hidden md:block">
            <Table aria-label={t("requests")}>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("store")}</TableHead>
                  <TableHead>{t("owner")}</TableHead>
                  <TableHead>{t("businessType")}</TableHead>
                  <TableHead>{t("note")}</TableHead>
                  <TableHead>{t("submittedAt")}</TableHead>
                  {isAdmin ? <TableHead>{t("actions")}</TableHead> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>
                      <div className="font-bold">{row.storeName}</div>
                      {row.storeNameAlt ? <div className="text-muted-foreground">{row.storeNameAlt}</div> : null}
                      <div>{ltr(row.link)}</div>
                    </TableCell>
                    <TableCell>
                      <div>{row.ownerName}</div>
                      <div className="text-muted-foreground">{ltr(row.contact)}</div>
                    </TableCell>
                    <TableCell>{row.businessType}</TableCell>
                    <TableCell className="max-w-64 whitespace-pre-line break-words">{row.note}</TableCell>
                    <TableCell className="whitespace-nowrap">{row.submittedAt}</TableCell>
                    {isAdmin ? <TableCell className="min-w-56">{actions(row, "table")}</TableCell> : null}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </section>
  );
}

function CardCell({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <div role="cell" className={wide ? "col-span-2 flex flex-col" : "flex flex-col"}>
      <span className="text-muted-foreground">{label}</span>
      <span className="whitespace-pre-line break-words font-medium">{children}</span>
    </div>
  );
}
