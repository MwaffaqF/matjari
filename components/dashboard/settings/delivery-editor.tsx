"use client";

import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { FormError } from "@/components/form/form-error";
import { SubmitButton } from "@/components/form/submit-button";
import { useServerForm } from "@/components/form/use-server-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { FormState } from "@/lib/form-state";
import { SaveStatus } from "./save-status";

export type DeliveryTypeKey = "pickup" | "store_delivery" | "courier";

export type DeliveryMethodView = {
  id?: string;
  type: DeliveryTypeKey;
  nameAr: string;
  nameEn: string;
  active: boolean;
  fees: Record<string, string>; // cityId -> fee text
};

export type CityView = { id: string; name: string };

export function DeliveryEditor({
  methods,
  cities,
  currencySymbol,
  action,
}: {
  methods: DeliveryMethodView[];
  cities: CityView[];
  currencySymbol: string;
  action: (fd: FormData) => Promise<FormState>;
}) {
  return (
    <div className="flex flex-col gap-4">
      {methods.map((m) => (
        <MethodCard key={m.type} initial={m} cities={cities} currencySymbol={currencySymbol} action={action} />
      ))}
    </div>
  );
}

function MethodCard({
  initial,
  cities,
  currencySymbol,
  action,
}: {
  initial: DeliveryMethodView;
  cities: CityView[];
  currencySymbol: string;
  action: (fd: FormData) => Promise<FormState>;
}) {
  const t = useTranslations("settings");
  const { state, pending, onSubmit } = useServerForm(action);
  const [active, setActive] = useState(initial.active);
  const [fees, setFees] = useState<Record<string, string>>(initial.fees);
  const [allFee, setAllFee] = useState("");
  const isPickup = initial.type === "pickup";
  const prefix = `dm-${initial.type}`;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    const form = event.currentTarget;
    const fd = new FormData(form);
    const payload = {
      id: initial.id,
      type: initial.type,
      nameAr: String(fd.get("nameAr") ?? ""),
      nameEn: String(fd.get("nameEn") ?? ""),
      active,
      cities: isPickup ? [] : Object.entries(fees).map(([cityId, fee]) => ({ cityId, fee })),
    };
    (form.elements.namedItem("method") as HTMLInputElement).value = JSON.stringify(payload);
    onSubmit(event);
  };

  const toggleCity = (id: string, on: boolean) => {
    const next = { ...fees };
    if (on) next[id] = next[id] ?? allFee ?? "";
    else delete next[id];
    setFees(next);
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 rounded-xl border bg-card p-4" noValidate>
      <input type="hidden" name="method" />
      <label className="flex min-h-11 items-center justify-between gap-3">
        <span className="font-heading text-lg font-bold">{t(`deliveryTypes.${initial.type}`)}</span>
        <span className="flex items-center gap-2 text-sm">
          {t("enabled")}
          <input type="checkbox" className="size-5 accent-[var(--primary)]" checked={active} onChange={(e) => setActive(e.target.checked)} />
        </span>
      </label>
      {active ? (
        <>
          <div className="flex flex-col gap-2">
            <label htmlFor={`${prefix}-nameAr`} className="text-sm font-medium">{t("methodName")}</label>
            <Input id={`${prefix}-nameAr`} name="nameAr" maxLength={60} defaultValue={initial.nameAr} />
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor={`${prefix}-nameEn`} className="text-sm font-medium">{t("methodNameEn")}</label>
            <Input id={`${prefix}-nameEn`} name="nameEn" dir="ltr" maxLength={60} defaultValue={initial.nameEn} />
          </div>
          {isPickup ? (
            <p className="text-sm text-muted-foreground">{t("pickupHint")}</p>
          ) : (
            <fieldset className="flex flex-col gap-3">
              <legend className="mb-1 text-sm font-medium">{t("cityFees")}</legend>
              <div className="flex items-end gap-2">
                <div className="flex flex-1 flex-col gap-2">
                  <label htmlFor={`${prefix}-all`} className="text-sm text-muted-foreground">{t("sameFeeAll")}</label>
                  <Input id={`${prefix}-all`} dir="ltr" inputMode="decimal" value={allFee} onChange={(e) => setAllFee(e.target.value)} />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setFees(Object.fromEntries(cities.map((c) => [c.id, allFee])))}
                >
                  {t("applyAll")}
                </Button>
              </div>
              <ul className="flex flex-col divide-y rounded-lg border">
                {cities.map((c) => {
                  const on = c.id in fees;
                  return (
                    <li key={c.id} className="flex items-center gap-3 px-3 py-2">
                      <label className="flex min-h-11 flex-1 items-center gap-3">
                        <input type="checkbox" className="size-5 accent-[var(--primary)]" checked={on} onChange={(e) => toggleCity(c.id, e.target.checked)} />
                        <span>{c.name}</span>
                      </label>
                      {on ? (
                        <div className="flex items-center gap-1">
                          <Input
                            aria-label={`${t("feePlaceholder")} — ${c.name}`}
                            dir="ltr"
                            inputMode="decimal"
                            className="w-28"
                            value={fees[c.id]}
                            onChange={(e) => setFees({ ...fees, [c.id]: e.target.value })}
                          />
                          <span className="text-sm text-muted-foreground">{currencySymbol}</span>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </fieldset>
          )}
        </>
      ) : null}
      <FormError error={state?.error} />
      <SaveStatus ok={state?.ok} />
      <SubmitButton pending={pending}>{t("save")}</SubmitButton>
    </form>
  );
}
