import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { CheckField, TextField } from "@/components/admin/fields";
import { ActionForm } from "@/components/dashboard/catalog/action-form";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { getProductTypeAdmin } from "@/server/admin/reference";
import { requirePlatformRole } from "@/server/auth/guards";
import { sectionPath } from "@/server/routing/urls";
import { deleteAttributeAction, saveAttributeAction, saveProductTypeAction } from "../../actions";

const KINDS = ["text", "number", "select", "multi_select", "color"] as const;
type Opt = { value: string; labelAr: string; labelEn?: string };

export default async function ProductTypePage({ params }: PageProps<"/a/settings/product-types/[id]">) {
  await requirePlatformRole("admin");
  const { id } = await params;
  const type = await getProductTypeAdmin(id);
  if (!type) notFound();
  const t = await getTranslations("admin");

  const attrForm = (a?: (typeof type.attributes)[number]) => {
    const k = a?.id ?? "new";
    const opts = ((a?.options ?? []) as Opt[]).map((o) => (o.labelEn ? `${o.labelAr} | ${o.labelEn}` : o.labelAr)).join("\n");
    return (
      <ActionForm action={saveAttributeAction} fields={{ productTypeId: type.id, ...(a ? { id: a.id } : {}) }} successMessage={t("savedShort")} className="flex flex-col gap-2">
        <div className="grid gap-2 sm:grid-cols-4">
          {!a ? <TextField id={`${k}-key`} name="key" label={t("refKey")} dir="ltr" required /> : null}
          <TextField id={`${k}-ar`} name="labelAr" label={t("nameArLabel")} defaultValue={a?.labelAr} required />
          <TextField id={`${k}-en`} name="labelEn" label={t("nameEnLabel")} defaultValue={a?.labelEn} dir="ltr" />
          <div className="flex flex-col gap-1">
            <label htmlFor={`${k}-kind`} className="text-xs text-muted-foreground">
              {t("attrKind")}
            </label>
            <NativeSelect id={`${k}-kind`} name="kind" defaultValue={a?.kind ?? "select"}>
              {KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {t(`attrKinds.${kind}`)}
                </option>
              ))}
            </NativeSelect>
          </div>
          <TextField id={`${k}-sort`} name="sortOrder" label={t("sortOrder")} defaultValue={a?.sortOrder ?? 0} type="number" />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${k}-options`} className="text-xs text-muted-foreground">
            {t("attrOptions")}
          </label>
          <Textarea id={`${k}-options`} name="options" rows={3} defaultValue={opts} />
        </div>
        <div className="flex flex-wrap gap-x-4">
          <CheckField name="isVariant" label={t("attrIsVariant")} defaultChecked={a?.isVariant} />
          <CheckField name="required" label={t("attrRequired")} defaultChecked={a?.required} />
        </div>
        <Button type="submit" variant="outline" size="sm" className="self-start">
          {a ? t("save") : t("addAttribute")}
        </Button>
      </ActionForm>
    );
  };

  return (
    <section className="flex flex-col gap-4">
      <a href={sectionPath("admin", "/settings/product-types")} className="min-h-11 content-center self-start text-sm text-link underline underline-offset-4">
        {t("backToProductTypes")}
      </a>
      <h1 className="text-2xl font-bold">
        {type.nameAr} <span className="font-mono text-sm text-muted-foreground" dir="ltr">{type.key}</span>
      </h1>
      <Card>
        <ActionForm action={saveProductTypeAction} fields={{ id: type.id }} successMessage={t("savedShort")} className="grid gap-2 sm:grid-cols-4 sm:items-end">
          <TextField id="type-ar" name="nameAr" label={t("nameArLabel")} defaultValue={type.nameAr} required />
          <TextField id="type-en" name="nameEn" label={t("nameEnLabel")} defaultValue={type.nameEn} dir="ltr" required />
          <TextField id="type-sort" name="sortOrder" label={t("sortOrder")} defaultValue={type.sortOrder} type="number" />
          <Button type="submit" variant="outline">
            {t("save")}
          </Button>
        </ActionForm>
      </Card>
      <p className="text-sm text-muted-foreground">{t("attrWarning", { count: type._count.products })}</p>
      {type.attributes.map((a) => (
        <Card key={a.id} data-testid={`attr-${a.key}`}>
          <h2 className="font-bold">
            {a.labelAr} <span className="font-mono text-xs text-muted-foreground" dir="ltr">{a.key}</span>
          </h2>
          {attrForm(a)}
          <ActionForm action={deleteAttributeAction} fields={{ id: a.id }} confirmMessage={t("attrDeleteConfirm")}>
            <Button type="submit" variant="ghost" size="sm" className="text-destructive">
              {t("delete")}
            </Button>
          </ActionForm>
        </Card>
      ))}
      <Card>
        <h2 className="font-bold">{t("newAttribute")}</h2>
        {attrForm()}
      </Card>
    </section>
  );
}
