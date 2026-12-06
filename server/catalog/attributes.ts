import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { AttributeKind } from "@/generated/prisma/client";
import { recordAudit } from "@/server/audit/audit";
import { unscopedDb } from "@/server/db/client";
import { CatalogError } from "./categories";

/**
 * Attribute definitions: platform-wide ones (storeId null) plus a store's own custom ones. The
 * model is not available on scopedDb (optional storeId), so EVERY query here filters storeId
 * explicitly: `storeId: null` or `storeId: <the caller's store>`.
 */
export type AttributeOption = { value: string; labelAr: string; labelEn?: string };
export type AttributeDef = {
  id: string;
  productTypeId: string;
  key: string;
  labelAr: string;
  labelEn: string | null;
  kind: AttributeKind;
  options: AttributeOption[];
  isVariant: boolean;
  required: boolean;
  custom: boolean;
};

function toDef(a: { id: string; productTypeId: string; storeId: string | null; key: string; labelAr: string; labelEn: string | null; kind: AttributeKind; options: unknown; isVariant: boolean; required: boolean }): AttributeDef {
  return {
    id: a.id,
    productTypeId: a.productTypeId,
    key: a.key,
    labelAr: a.labelAr,
    labelEn: a.labelEn,
    kind: a.kind,
    options: Array.isArray(a.options) ? (a.options as AttributeOption[]) : [],
    isVariant: a.isVariant,
    required: a.required,
    custom: a.storeId !== null,
  };
}

/** Platform + this store's attributes, for all product types (grouped by type id). */
export async function listAttributesByType(storeId: string): Promise<Record<string, AttributeDef[]>> {
  const rows = await unscopedDb.attributeDefinition.findMany({
    where: { OR: [{ storeId: null }, { storeId }] },
    orderBy: [{ storeId: { sort: "asc", nulls: "first" } }, { sortOrder: "asc" }, { createdAt: "asc" }],
  });
  const out: Record<string, AttributeDef[]> = {};
  for (const r of rows) (out[r.productTypeId] ??= []).push(toDef(r));
  return out;
}

/**
 * Validates specification values for a product type: only known, non-variant attributes; text ≤200,
 * number finite, select/colour one of the options, multi-select a subset. Empty values are dropped.
 */
export async function validateSpecifications(storeId: string, productTypeId: string, raw: Record<string, unknown>): Promise<Record<string, string | number | string[]>> {
  const defs = ((await listAttributesByType(storeId))[productTypeId] ?? []).filter((d) => !d.isVariant);
  const byKey = new Map(defs.map((d) => [d.key, d]));
  const out: Record<string, string | number | string[]> = {};
  for (const [key, value] of Object.entries(raw)) {
    const def = byKey.get(key);
    if (!def) throw new CatalogError("attribute_invalid");
    const allowed = new Set(def.options.map((o) => o.value));
    if (def.kind === "multi_select") {
      const values = (Array.isArray(value) ? value : [value]).map(String).filter((v) => v !== "");
      if (values.some((v) => !allowed.has(v))) throw new CatalogError("attribute_invalid");
      if (values.length > 0) out[key] = [...new Set(values)];
      continue;
    }
    const text = typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "";
    if (text === "") continue;
    if (def.kind === "number") {
      const n = Number(text.replace(",", "."));
      if (!Number.isFinite(n)) throw new CatalogError("attribute_invalid");
      out[key] = n;
    } else if (def.kind === "select" || def.kind === "color") {
      if (!allowed.has(text)) throw new CatalogError("attribute_invalid");
      out[key] = text;
    } else {
      if (text.length > 200) throw new CatalogError("attribute_invalid");
      out[key] = text;
    }
  }
  for (const d of defs) if (d.required && out[d.key] === undefined) throw new CatalogError("attribute_invalid");
  return out;
}

const customSchema = z.object({
  productTypeId: z.string().min(1),
  labelAr: z.string().trim().min(1).max(40),
  labelEn: z
    .string()
    .trim()
    .max(40)
    .optional()
    .transform((v) => (v ? v : null)),
  kind: z.enum(["text", "number", "select", "multi_select"]),
  options: z.array(z.string().trim().min(1).max(40)).max(30),
});

/** Adds a store custom attribute (specification field) to a product type. */
export async function addCustomAttribute(actorId: string, storeId: string, input: z.input<typeof customSchema>, ip?: string | null): Promise<{ id: string }> {
  const data = customSchema.parse(input);
  if (!(await unscopedDb.productType.findUnique({ where: { id: data.productTypeId }, select: { id: true } }))) throw new CatalogError("type_invalid");
  const isChoice = data.kind === "select" || data.kind === "multi_select";
  const optionLabels = [...new Set(data.options)];
  if (isChoice && optionLabels.length < 2) throw new CatalogError("attribute_invalid");
  // Same label twice on one type (platform or this store) is refused; keys are generated.
  const clash = await unscopedDb.attributeDefinition.count({
    where: { productTypeId: data.productTypeId, OR: [{ storeId: null }, { storeId }], labelAr: data.labelAr },
  });
  if (clash > 0) throw new CatalogError("attribute_duplicate");
  const count = await unscopedDb.attributeDefinition.count({ where: { productTypeId: data.productTypeId, storeId } });
  if (count >= 20) throw new CatalogError("attribute_invalid");
  const row = await unscopedDb.attributeDefinition.create({
    data: {
      productTypeId: data.productTypeId,
      storeId,
      key: `c_${randomUUID().replace(/-/g, "").slice(0, 10)}`,
      labelAr: data.labelAr,
      labelEn: data.labelEn,
      kind: data.kind,
      options: isChoice ? optionLabels.map((label, i) => ({ value: `o${i + 1}`, labelAr: label })) : [],
      isVariant: false,
      required: false,
      sortOrder: 100 + count,
    },
  });
  await recordAudit({ actorId, storeId, action: "catalog.attribute_added", targetType: "attribute", targetId: row.id, after: data, ip: ip ?? undefined });
  return { id: row.id };
}

/** Deletes one of this store's custom attributes (never a platform one). Saved values stay in products until edited. */
export async function deleteCustomAttribute(actorId: string, storeId: string, id: string, ip?: string | null): Promise<void> {
  const res = await unscopedDb.attributeDefinition.deleteMany({ where: { id, storeId } });
  if (res.count === 0) throw new CatalogError("not_found");
  await recordAudit({ actorId, storeId, action: "catalog.attribute_deleted", targetType: "attribute", targetId: id, ip: ip ?? undefined });
}
