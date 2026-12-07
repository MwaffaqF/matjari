"use client";

import { useTranslations } from "next-intl";
import { useMemo, useState, useTransition } from "react";
import { FormError } from "@/components/form/form-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ErrorKey, FormState } from "@/lib/form-state";

export type VariantAxis = { key: string; label: string; options: { value: string; label: string; swatch?: string }[] };
export type VariantRowInit = { values: Record<string, string>; price: string; stock: string; active: boolean };

const keyOf = (values: Record<string, string>) => JSON.stringify(Object.fromEntries(Object.entries(values).sort(([a], [b]) => a.localeCompare(b))));

function combos(axes: { key: string; values: string[] }[]): Record<string, string>[] {
  const used = axes.filter((a) => a.values.length > 0);
  if (used.length === 0) return [];
  return used.reduce<Record<string, string>[]>((acc, a) => acc.flatMap((c) => a.values.map((v) => ({ ...c, [a.key]: v }))), [{}]);
}

/** Pick the available sizes/colours; the table of combinations is generated with price and stock per row. */
export function VariantsEditor({
  productId,
  axes,
  initial,
  basePrice,
  action,
}: {
  productId: string;
  axes: VariantAxis[];
  initial: VariantRowInit[];
  basePrice: string;
  action: (fd: FormData) => Promise<FormState>;
}) {
  const t = useTranslations("catalog");
  const [selected, setSelected] = useState<Record<string, string[]>>(() => {
    const out: Record<string, string[]> = {};
    for (const a of axes) out[a.key] = a.options.map((o) => o.value).filter((v) => initial.some((r) => r.active && r.values[a.key] === v));
    return out;
  });
  const [rows, setRows] = useState<Record<string, VariantRowInit>>(() => Object.fromEntries(initial.map((r) => [keyOf(r.values), r])));
  const [error, setError] = useState<ErrorKey>();
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();

  const table = useMemo(() => combos(axes.map((a) => ({ key: a.key, values: selected[a.key] ?? [] }))), [axes, selected]);
  const label = (axisKey: string, value: string) => axes.find((a) => a.key === axisKey)?.options.find((o) => o.value === value)?.label ?? value;
  const rowFor = (values: Record<string, string>): VariantRowInit => rows[keyOf(values)] ?? { values, price: "", stock: "", active: true };
  const update = (values: Record<string, string>, patch: Partial<VariantRowInit>) => {
    setSaved(false);
    setRows({ ...rows, [keyOf(values)]: { ...rowFor(values), ...patch } });
  };
  const toggle = (axisKey: string, value: string) => {
    setSaved(false);
    const cur = selected[axisKey] ?? [];
    const order = axes.find((a) => a.key === axisKey)!.options.map((o) => o.value);
    const next = cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value].sort((x, y) => order.indexOf(x) - order.indexOf(y));
    setSelected({ ...selected, [axisKey]: next });
  };

  const save = () =>
    start(async () => {
      const fd = new FormData();
      fd.set("productId", productId);
      fd.set("rows", JSON.stringify(table.map((values) => ({ ...rowFor(values), values }))));
      const res = await action(fd);
      setError(res?.error);
      setSaved(Boolean(res?.ok));
    });

  if (axes.length === 0) return null;

  return (
    <section className="flex flex-col gap-4 rounded-xl border bg-card p-4">
      <h2 className="font-heading text-lg font-bold">{t("variants")}</h2>
      <p className="text-sm text-muted-foreground">{t("variantsHint")}</p>
      {axes.map((a) => (
        <div key={a.key} role="group" aria-labelledby={`axis-${a.key}`} className="flex flex-col gap-2">
          <span id={`axis-${a.key}`} className="text-sm font-medium">{a.label}</span>
          <div className="flex flex-wrap gap-2">
            {a.options.map((o) => {
              const on = (selected[a.key] ?? []).includes(o.value);
              return (
                <button
                  key={o.value}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(a.key, o.value)}
                  className={"flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full border px-3 text-sm " + (on ? "border-primary bg-primary text-primary-foreground" : "bg-card")}
                >
                  {o.swatch ? <span aria-hidden className="size-4 rounded-full border" style={{ backgroundColor: o.swatch }} /> : null}
                  {o.label}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      {table.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("noCombinations")}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[28rem] text-sm">
            <thead>
              <tr className="text-start text-muted-foreground">
                <th className="p-2 text-start font-medium">{t("combination")}</th>
                <th className="p-2 text-start font-medium">{t("variantPrice")}</th>
                <th className="p-2 text-start font-medium">{t("variantStock")}</th>
                <th className="p-2 text-start font-medium">{t("variantActive")}</th>
              </tr>
            </thead>
            <tbody>
              {table.map((values) => {
                const r = rowFor(values);
                const name = Object.entries(values).map(([k, v]) => label(k, v)).join(" / ");
                return (
                  <tr key={keyOf(values)} className="border-t">
                    <td className="p-2 font-medium">{name}</td>
                    <td className="p-2">
                      <Input dir="ltr" inputMode="decimal" aria-label={`${t("variantPrice")} — ${name}`} placeholder={basePrice} value={r.price} onChange={(e) => update(values, { price: e.target.value })} className="w-28" />
                    </td>
                    <td className="p-2">
                      <Input dir="ltr" inputMode="numeric" aria-label={`${t("variantStock")} — ${name}`} value={r.stock} onChange={(e) => update(values, { stock: e.target.value })} className="w-20" />
                    </td>
                    <td className="p-2">
                      <input type="checkbox" aria-label={`${t("variantActive")} — ${name}`} checked={r.active} onChange={(e) => update(values, { active: e.target.checked })} className="size-5 accent-[var(--primary)]" />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <FormError error={error} />
      <div role="status" aria-live="polite" className="empty:hidden">
        {saved ? <p className="text-sm font-medium text-link">{t("variantsSaved")}</p> : null}
      </div>
      <Button type="button" onClick={save} disabled={pending} aria-busy={pending}>
        {t("saveVariants")}
      </Button>
    </section>
  );
}
