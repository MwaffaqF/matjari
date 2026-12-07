/**
 * Database clients.
 *
 * - `unscopedDb`: the raw Prisma client. Only for platform-admin and cross-store paths
 *   (auth, store lookup by slug, store-request approval).
 * - `scopedDb(storeId)`: the client every store-owned code path must use. For each model in
 *   `STORE_SCOPED_MODELS` it confines the TOP-LEVEL operation to one store:
 *     - find/count/aggregate/groupBy/update/delete (and the *Many variants) get `storeId` added
 *       to `where` (AND-ed with whatever the caller passed, so OR/NOT cannot widen the result);
 *     - findUnique/findUniqueOrThrow are rewritten to findFirst/findFirstOrThrow with the filter
 *       (compound unique keys such as `storeId_featureKey` are flattened into plain fields);
 *     - update/delete by unique key add `storeId` to the unique `where`, so another store's row
 *       is "not found" (P2025) and is never touched;
 *     - create/createMany/createManyAndReturn/upsert.create get `storeId` set on every row;
 *     - a `storeId` that differs from the scope in `where` or in `data` (create, update,
 *       updateMany, upsert.create, upsert.update), or any write through the `store` relation
 *       field, throws `StoreScopeError` before a query is sent.
 *   Every other model operation is confined too (scopedDb is a confinement boundary):
 *     - platform reference models (`REFERENCE_MODELS`: Currency, Country, City, Plan, AddOn,
 *       ProductType, PlatformSetting) are READ-ONLY (find*, count, aggregate, groupBy) and
 *       SCALAR-ONLY: `include` or a relation field in select/where/having/orderBy/cursor throws
 *       (those relations lead to every store's data); writes throw `StoreScopeError`;
 *     - all other models (Store, User, Session, AuditLog, AttributeDefinition, and any model added
 *       later) throw `StoreScopeError` and are absent from the `ScopedDb` type. Store-facing code
 *       reads its own Store row through guarded `unscopedDb` paths, never through scopedDb.
 *       AttributeDefinition (optional storeId) is excluded until store-aware handling exists;
 *     - raw SQL ($queryRaw, $queryRawUnsafe, $executeRaw, $executeRawUnsafe, $queryRawTyped,
 *       $runCommandRaw) throws `StoreScopeError` and is absent from the type;
 *     - unknown operations on scoped models throw.
 *
 * TRAVERSAL - include/select/where/having/orderBy on a scoped model may follow relations only to
 * other scoped models (the database guarantees those rows belong to the same store: composite
 * foreign keys, plus triggers for optional links) or scalar-only into reference models; any other
 * relation (store, user, ...) throws `StoreScopeError`. See SCOPED_RELATIONS.
 *
 * WRITES - scoped writes accept scalar columns only: any relation key in data/create/update (nested
 * create/connect/update, including `store`) throws `StoreScopeError`. Create child rows with their
 * own top-level scoped call using scalar foreign keys (`productId`); the database rejects a foreign
 * key that points at another store's row, and `storeId` itself can never change (trigger).
 *
 * CURSORS - a pagination cursor may only be `{ id }`; it is rewritten to the `(storeId, id)` unique
 * key, so a foreign id never anchors the page.
 */
import { PrismaPg } from "@prisma/adapter-pg";
import type { ITXClientDenyList } from "@prisma/client/runtime/client";
import { Prisma, PrismaClient } from "@/generated/prisma/client";
import { env } from "@/server/env";

const globalForPrisma = globalThis as unknown as { unscopedDb?: PrismaClient };

function createClient(): PrismaClient {
  const adapter = new PrismaPg({ connectionString: env.DATABASE_URL });
  return new PrismaClient({ adapter });
}

/** Unscoped client. Only for platform-admin and cross-store paths (auth, slug lookup, request approval). */
export const unscopedDb: PrismaClient = globalForPrisma.unscopedDb ?? createClient();

if (env.NODE_ENV !== "production") globalForPrisma.unscopedDb = unscopedDb;

/** Models owned by a single store. Every one has a required `storeId` column. */
export const STORE_SCOPED_MODELS = [
  "StoreMember",
  "Category",
  "Product",
  "ProductCategory",
  "ProductImage",
  "ProductVariant",
  "Offer",
  "OfferTarget",
  "DeliveryMethod",
  "StoreCity",
  "Order",
  "OrderItem",
  "OrderStatusChange",
  "StoreFeature",
  "PushSubscription",
] as const satisfies readonly Prisma.ModelName[];

export type StoreScopedModel = (typeof STORE_SCOPED_MODELS)[number];

/** Platform reference models that scoped code may read (never write) through scopedDb. */
export const REFERENCE_MODELS = [
  "Currency",
  "Country",
  "City",
  "Plan",
  "AddOn",
  "ProductType",
  "PlatformSetting",
] as const satisfies readonly Prisma.ModelName[];

export type ReferenceModel = (typeof REFERENCE_MODELS)[number];

const REFERENCE_READ_OPERATIONS = [
  "findUnique",
  "findUniqueOrThrow",
  "findFirst",
  "findFirstOrThrow",
  "findMany",
  "count",
  "aggregate",
  "groupBy",
] as const;

/** Thrown when a scoped call tries to read or write outside its store. */
export class StoreScopeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StoreScopeError";
  }
}

// ---------------------------------------------------------------------------
// Runtime
// ---------------------------------------------------------------------------

const SCOPED = new Set<string>(STORE_SCOPED_MODELS);
const REFERENCE = new Set<string>(REFERENCE_MODELS);
const READ_OPERATIONS = new Set<string>(REFERENCE_READ_OPERATIONS);

/** Scalar columns of each reference model; anything else in args is a relation (which could reach store data). */
const REFERENCE_SCALARS: Record<ReferenceModel, ReadonlySet<string>> = {
  Currency: new Set(Object.values(Prisma.CurrencyScalarFieldEnum)),
  Country: new Set(Object.values(Prisma.CountryScalarFieldEnum)),
  City: new Set(Object.values(Prisma.CityScalarFieldEnum)),
  Plan: new Set(Object.values(Prisma.PlanScalarFieldEnum)),
  AddOn: new Set(Object.values(Prisma.AddOnScalarFieldEnum)),
  ProductType: new Set(Object.values(Prisma.ProductTypeScalarFieldEnum)),
  PlatformSetting: new Set(Object.values(Prisma.PlatformSettingScalarFieldEnum)),
};

const LOGICAL_KEYS = new Set(["AND", "OR", "NOT"]);
const AGGREGATE_KEYS = new Set(["_count", "_avg", "_sum", "_min", "_max"]);

/**
 * Reference models relate to store data (ProductType.products, City.orders, Currency.stores, ...),
 * so reads through scopedDb may only touch their scalar columns: no `include`, no relation
 * fields in select/where/having/orderBy/cursor.
 */
function assertReferenceArgsScalarOnly(model: ReferenceModel, operation: string, args: unknown): void {
  const scalars = REFERENCE_SCALARS[model];
  const reject = (place: string): never => {
    throw new StoreScopeError(
      `${model}.${operation}: ${place} reaches a relation; reference models expose only scalar columns on scopedDb`,
    );
  };
  const checkFilter = (value: unknown, place: string): void => {
    if (Array.isArray(value)) return value.forEach((v) => checkFilter(v, place));
    if (!isObj(value)) return;
    for (const [key, inner] of Object.entries(value)) {
      if (scalars.has(key)) continue;
      if (LOGICAL_KEYS.has(key)) checkFilter(inner, place);
      else if (key.includes("_") && isObj(inner) && Object.keys(inner).every((k) => scalars.has(k))) continue;
      else reject(`${place}.${key}`);
    }
  };
  const checkOrderBy = (value: unknown): void => {
    if (Array.isArray(value)) return value.forEach(checkOrderBy);
    if (!isObj(value)) return;
    for (const [key, inner] of Object.entries(value)) {
      if (scalars.has(key)) continue;
      if (AGGREGATE_KEYS.has(key) && isObj(inner) && Object.keys(inner).every((k) => scalars.has(k))) continue;
      reject(`orderBy.${key}`);
    }
  };
  if (!isObj(args)) return;
  if (args.include !== undefined) reject("include");
  if (isObj(args.select)) {
    for (const key of Object.keys(args.select)) if (!scalars.has(key)) reject(`select.${key}`);
  }
  checkFilter(args.where, "where");
  checkFilter(args.having, "having");
  checkFilter(args.cursor, "cursor");
  checkOrderBy(args.orderBy);
}

/**
 * Relation fields of every scoped model and the model they lead to. Kept in step with
 * prisma/schema.prisma by a unit test. Links between scoped models are guaranteed same-store by
 * the database (composite foreign keys, plus triggers for optional links), so traversal between
 * scoped models is safe; traversal into any other model is refused, except scalar-only reads of
 * reference models.
 */
export const SCOPED_RELATIONS: Record<StoreScopedModel, Record<string, Prisma.ModelName>> = {
  StoreMember: { user: "User", store: "Store" },
  StoreFeature: { store: "Store", enabledBy: "User" },
  Category: { store: "Store", parent: "Category", children: "Category", products: "ProductCategory", offerTargets: "OfferTarget" },
  Product: {
    store: "Store",
    productType: "ProductType",
    categories: "ProductCategory",
    images: "ProductImage",
    variants: "ProductVariant",
    offerTargets: "OfferTarget",
    orderItems: "OrderItem",
  },
  ProductCategory: { store: "Store", product: "Product", category: "Category" },
  ProductImage: { store: "Store", product: "Product" },
  ProductVariant: { store: "Store", product: "Product", orderItems: "OrderItem" },
  Offer: { store: "Store", targets: "OfferTarget", orderItems: "OrderItem" },
  OfferTarget: { store: "Store", offer: "Offer", product: "Product", category: "Category" },
  DeliveryMethod: { store: "Store", storeCities: "StoreCity", orders: "Order" },
  StoreCity: { store: "Store", deliveryMethod: "DeliveryMethod", city: "City" },
  Order: {
    store: "Store",
    deliveryMethod: "DeliveryMethod",
    city: "City",
    currency: "Currency",
    items: "OrderItem",
    statusChanges: "OrderStatusChange",
  },
  OrderItem: { store: "Store", order: "Order", product: "Product", variant: "ProductVariant", offer: "Offer" },
  OrderStatusChange: { store: "Store", order: "Order", by: "User" },
  PushSubscription: { store: "Store", user: "User" },
};

const RELATION_FILTER_OPS = new Set(["some", "every", "none", "is", "isNot"]);

/**
 * Check include/select/where/having/orderBy of a scoped model's args: every relation followed must
 * lead to another scoped model (checked recursively) or be a scalar-only read of a reference model.
 */
function assertScopedTraversal(model: StoreScopedModel, args: unknown, path: string): void {
  if (!isObj(args)) return;
  const relations = SCOPED_RELATIONS[model];
  const refuse = (place: string, target: string): never => {
    throw new StoreScopeError(`${path}: ${place} leads to ${target}, which is outside the store scope`);
  };
  const follow = (place: string, key: string, value: unknown, kind: "nested" | "filter" | "orderBy"): void => {
    const target = relations[key];
    if (target === undefined) return; // scalar (or unknown: Prisma validates it)
    if (SCOPED.has(target)) {
      const scoped = target as StoreScopedModel;
      if (kind === "nested") assertScopedTraversal(scoped, value, `${path}.${key}`);
      else if (kind === "filter") checkRelationFilter(scoped, value, `${place}.${key}`);
      else checkOrderByFor(scoped, value, `${place}.${key}`);
      return;
    }
    if (REFERENCE.has(target)) {
      const ref = target as ReferenceModel;
      if (kind === "nested") {
        if (value === true) return;
        assertReferenceArgsScalarOnly(ref, `${path}.${key}`, value);
      } else if (kind === "filter") {
        const inner = isObj(value) ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, RELATION_FILTER_OPS.has(k) ? v : { [k]: v }])) : value;
        for (const v of Object.values(isObj(inner) ? inner : {})) assertReferenceArgsScalarOnly(ref, `${place}.${key}`, { where: v });
      } else {
        assertReferenceArgsScalarOnly(ref, `${place}.${key}`, { orderBy: value });
      }
      return;
    }
    refuse(`${place}.${key}`, target);
  };
  const checkRelationFilter = (target: StoreScopedModel, value: unknown, place: string): void => {
    if (!isObj(value)) return;
    for (const [op, inner] of Object.entries(value)) {
      if (RELATION_FILTER_OPS.has(op)) assertScopedTraversal(target, { where: inner }, place);
      else assertScopedTraversal(target, { where: { [op]: inner } }, place);
    }
  };
  const checkFilter = (value: unknown, place: string): void => {
    if (Array.isArray(value)) return value.forEach((v) => checkFilter(v, place));
    if (!isObj(value)) return;
    for (const [key, inner] of Object.entries(value)) {
      if (LOGICAL_KEYS.has(key)) checkFilter(inner, place);
      else follow(place, key, inner, "filter");
    }
  };
  const checkOrderByFor = (target: StoreScopedModel, value: unknown, place: string): void =>
    assertScopedTraversal(target, { orderBy: value }, place);
  const checkOrderBy = (value: unknown, place: string): void => {
    if (Array.isArray(value)) return value.forEach((v) => checkOrderBy(v, place));
    if (!isObj(value)) return;
    for (const [key, inner] of Object.entries(value)) {
      if (key === "_count" || key === "_relevance") continue;
      follow(place, key, inner, "orderBy");
    }
  };
  const checkCount = (value: unknown, place: string): void => {
    if (value === true || !isObj(value)) return;
    const select = value.select;
    if (!isObj(select)) return;
    for (const [key, inner] of Object.entries(select)) {
      const target = relations[key];
      if (target !== undefined && !SCOPED.has(target)) refuse(`${place}._count.${key}`, target);
      if (target !== undefined && isObj(inner)) checkRelationFilter(target as StoreScopedModel, { some: inner.where }, `${place}._count.${key}`);
    }
  };
  for (const part of ["include", "select"] as const) {
    const value = args[part];
    if (!isObj(value)) continue;
    for (const [key, inner] of Object.entries(value)) {
      if (key === "_count") checkCount(inner, `${path}.${part}`);
      else if (inner !== false && inner !== undefined) follow(`${path}.${part}`, key, inner, "nested");
    }
  }
  if (args.cursor !== undefined && path.split(".").length > 2) {
    const c = args.cursor;
    if (!isObj(c) || Object.keys(c).length !== 1 || typeof c.id !== "string") {
      throw new StoreScopeError(`${path}: a nested cursor may only name a row by id`);
    }
  }
  checkFilter(args.where, `${path}.where`);
  checkFilter(args.having, `${path}.having`);
  checkOrderBy(args.orderBy, `${path}.orderBy`);
}

type Obj = Record<string, unknown>;

function isObj(value: unknown): value is Obj {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

type Ctx = { storeId: string; model: string; operation: string };

function fail(ctx: Ctx, detail: string): never {
  throw new StoreScopeError(`${ctx.model}.${ctx.operation}: ${detail}`);
}

/** Only `undefined` or exactly the scoped id is accepted (filters like `{ in: [...] }` are rejected). */
function assertOwnStoreId(value: unknown, ctx: Ctx, place: string): void {
  if (value !== undefined && value !== ctx.storeId) fail(ctx, `${place} storeId is outside the current store scope`);
}

/** Compound unique selectors (`a_b: { a, b }`) are the only top-level keys with an underscore. */
function isCompoundKey(key: string, value: unknown): value is Obj {
  return key.includes("_") && isObj(value);
}

function scopeWhere(where: unknown, ctx: Ctx): Obj {
  if (where === undefined) return { storeId: ctx.storeId };
  if (!isObj(where)) fail(ctx, "where must be an object");
  assertOwnStoreId(where.storeId, ctx, "where");
  for (const [key, value] of Object.entries(where)) {
    if (isCompoundKey(key, value)) assertOwnStoreId(value.storeId, ctx, `where.${key}`);
  }
  return { ...where, storeId: ctx.storeId };
}

/** Turn a WhereUniqueInput into a WhereInput (for the findUnique -> findFirst rewrite). */
function flattenUniqueWhere(where: unknown, ctx: Ctx): Obj {
  if (!isObj(where)) fail(ctx, "where must be an object");
  const flat: Obj = {};
  const extra: Obj[] = [];
  for (const [key, value] of Object.entries(where)) {
    if (!isCompoundKey(key, value)) {
      flat[key] = value;
      continue;
    }
    assertOwnStoreId(value.storeId, ctx, `where.${key}`);
    for (const [field, fieldValue] of Object.entries(value)) {
      if (field in where || field in flat) extra.push({ [field]: fieldValue });
      else flat[field] = fieldValue;
    }
  }
  if (extra.length > 0) {
    const and = flat.AND === undefined ? [] : Array.isArray(flat.AND) ? flat.AND : [flat.AND];
    flat.AND = [...and, ...extra];
  }
  return flat;
}

/** Scoped writes use scalar foreign keys only: any relation key (store, nested create/connect...) is refused. */
function assertNoStoreRelation(data: Obj, ctx: Ctx, place: string): void {
  const relations = SCOPED_RELATIONS[ctx.model as StoreScopedModel] ?? {};
  for (const key of Object.keys(data)) {
    if (key === "store" || key in relations) fail(ctx, `${place}.${key}: scoped writes must use scalar foreign keys, not relation writes`);
  }
}

function scopeCreateRow(row: unknown, ctx: Ctx, place: string): Obj {
  if (!isObj(row)) fail(ctx, `${place} must be an object`);
  assertNoStoreRelation(row, ctx, place);
  assertOwnStoreId(row.storeId, ctx, place);
  return { ...row, storeId: ctx.storeId };
}

function scopeCreateRows(data: unknown, ctx: Ctx): Obj | Obj[] {
  return Array.isArray(data)
    ? data.map((row, i) => scopeCreateRow(row, ctx, `data[${i}]`))
    : scopeCreateRow(data, ctx, "data");
}

function checkUpdateData(data: unknown, ctx: Ctx, place: string): unknown {
  if (!isObj(data)) return data; // let Prisma report invalid input
  assertNoStoreRelation(data, ctx, place);
  assertOwnStoreId(data.storeId, ctx, place);
  return data;
}

type QueryFn = (args: unknown, internalParams?: unknown) => Promise<unknown>;

/**
 * A pagination cursor may only name a row by `id` (nothing else: no filters, no other keys) and is
 * rewritten to the `(storeId, id)` unique key, so a foreign id simply matches no anchor row.
 */
function scopeCursor(cursor: unknown, ctx: Ctx): Obj {
  if (ctx.model === "ProductCategory") fail(ctx, "cursor pagination is not supported on this model");
  if (!isObj(cursor)) fail(ctx, "cursor must be an object");
  const keys = Object.keys(cursor);
  let id: unknown;
  if (keys.length === 1 && keys[0] === "id") id = cursor.id;
  else if (keys.length === 1 && keys[0] === "storeId_id" && isObj(cursor.storeId_id)) {
    assertOwnStoreId(cursor.storeId_id.storeId, ctx, "cursor.storeId_id");
    id = cursor.storeId_id.id;
  }
  if (typeof id !== "string") fail(ctx, "cursor may only name a row by id");
  return { storeId_id: { storeId: ctx.storeId, id } };
}

function scopeOperation(
  params: { model: string; operation: string; args: unknown; query: unknown },
  storeId: string,
): Promise<unknown> {
  const { model, operation } = params;
  const query = params.query as QueryFn;
  const ctx: Ctx = { storeId, model, operation };
  const args: Obj = isObj(params.args) ? { ...params.args } : {};
  assertScopedTraversal(model as StoreScopedModel, args, `${model}.${operation}`);
  if (args.cursor !== undefined) args.cursor = scopeCursor(args.cursor, ctx);

  switch (operation) {
    case "findUnique":
    case "findUniqueOrThrow": {
      // Prisma's public query-extension API cannot change the operation, so the rewrite passes
      // modified internal params as `query`'s second argument (runtime: `query(args, params = current)`),
      // which keeps the call inside the current transaction. Fail closed if the internals change.
      const internal = (params as { __internalParams?: unknown }).__internalParams;
      if (!isObj(internal) || typeof internal.action !== "string") {
        throw new Error("scopedDb: cannot rewrite findUnique; Prisma internals changed");
      }
      const action = operation === "findUnique" ? "findFirst" : "findFirstOrThrow";
      const jsModel = model.charAt(0).toLowerCase() + model.slice(1);
      const where = scopeWhere(flattenUniqueWhere(args.where, ctx), ctx);
      return query({ ...args, where }, { ...internal, action, clientMethod: `${jsModel}.${action}` });
    }
    case "findFirst":
    case "findFirstOrThrow":
    case "findMany":
    case "count":
    case "aggregate":
    case "groupBy":
    case "delete":
    case "deleteMany":
      return query({ ...args, where: scopeWhere(args.where, ctx) });
    case "update":
    case "updateMany":
    case "updateManyAndReturn":
      return query({ ...args, where: scopeWhere(args.where, ctx), data: checkUpdateData(args.data, ctx, "data") });
    case "create":
      return query({ ...args, data: scopeCreateRow(args.data, ctx, "data") });
    case "createMany":
    case "createManyAndReturn":
      return query({ ...args, data: scopeCreateRows(args.data, ctx) });
    case "upsert":
      return query({
        ...args,
        where: scopeWhere(args.where, ctx),
        create: scopeCreateRow(args.create, ctx, "create"),
        update: checkUpdateData(args.update, ctx, "update"),
      });
    default:
      return fail(ctx, "operation is not supported by scopedDb");
  }
}

function buildScopedClient(storeId: string) {
  return unscopedDb.$extends({
    name: "store-scope",
    query: {
      // Top-level $allOperations sees model operations AND raw operations ($queryRaw, ...),
      // so everything not explicitly allowed below is rejected (fail closed).
      $allOperations(params) {
        const { model, operation } = params;
        if (model === undefined) {
          throw new StoreScopeError(`${operation}: raw queries are not available on scopedDb`);
        }
        if (SCOPED.has(model)) {
          return scopeOperation({ ...params, model }, storeId);
        }
        if (REFERENCE.has(model)) {
          if (READ_OPERATIONS.has(operation)) {
            assertReferenceArgsScalarOnly(model as ReferenceModel, operation, params.args);
            return params.query(params.args);
          }
          throw new StoreScopeError(`${model}.${operation}: reference models are read-only on scopedDb`);
        }
        throw new StoreScopeError(`${model}.${operation}: model is not available on scopedDb; use a guarded unscopedDb path`);
      },
    },
  });
}

// ---------------------------------------------------------------------------
// Types: on scoped models, create-style inputs take `storeId` as optional (the scope sets it).
// Only the unchecked (scalar foreign key) input shape is offered, matching the runtime guard.
// ---------------------------------------------------------------------------

type ExtendedClient = ReturnType<typeof buildScopedClient>;
type ScopedKey = Uncapitalize<StoreScopedModel>;

type ScopedRow<T> = T extends unknown
  ? T extends { storeId: string }
    ? Omit<T, "storeId"> & { storeId?: string }
    : never
  : never;
type ScopedRows<T> = T extends readonly (infer E)[] ? ScopedRow<E>[] : ScopedRow<T>;

type ScopedCreateArgs<D> = Omit<Prisma.Args<D, "create">, "data"> & {
  data: ScopedRow<Prisma.Args<D, "create">["data"]>;
};
type ScopedCreateManyArgs<D> = Omit<Prisma.Args<D, "createMany">, "data"> & {
  data: ScopedRows<Prisma.Args<D, "createMany">["data"]>;
};
type ScopedCreateManyAndReturnArgs<D> = Omit<Prisma.Args<D, "createManyAndReturn">, "data"> & {
  data: ScopedRows<Prisma.Args<D, "createManyAndReturn">["data"]>;
};
type ScopedUpsertArgs<D> = Omit<Prisma.Args<D, "upsert">, "create"> & {
  create: ScopedRow<Prisma.Args<D, "upsert">["create"]>;
};

type ScopedDelegate<D> = Omit<D, "create" | "createMany" | "createManyAndReturn" | "upsert"> & {
  create<A extends ScopedCreateArgs<D>>(
    args: Prisma.Exact<A, ScopedCreateArgs<D>>,
  ): Prisma.PrismaPromise<Prisma.Result<D, A, "create">>;
  createMany<A extends ScopedCreateManyArgs<D>>(
    args: Prisma.Exact<A, ScopedCreateManyArgs<D>>,
  ): Prisma.PrismaPromise<Prisma.BatchPayload>;
  createManyAndReturn<A extends ScopedCreateManyAndReturnArgs<D>>(
    args: Prisma.Exact<A, ScopedCreateManyAndReturnArgs<D>>,
  ): Prisma.PrismaPromise<Prisma.Result<D, A, "createManyAndReturn">>;
  upsert<A extends ScopedUpsertArgs<D>>(
    args: Prisma.Exact<A, ScopedUpsertArgs<D>>,
  ): Prisma.PrismaPromise<Prisma.Result<D, A, "upsert">>;
};

type TransactionOptions = {
  maxWait?: number;
  timeout?: number;
  isolationLevel?: Prisma.TransactionIsolationLevel;
};

type ReferenceKey = Uncapitalize<ReferenceModel>;
type AnyModelKey = Uncapitalize<Prisma.ModelName>;
type RawMethod = "$queryRaw" | "$queryRawUnsafe" | "$executeRaw" | "$executeRawUnsafe" | "$queryRawTyped" | "$runCommandRaw";

type ReferenceDelegate<D> = Pick<D, Extract<keyof D, (typeof REFERENCE_READ_OPERATIONS)[number]>>;

/** Every model delegate and raw method is removed, then only scoped and read-only reference delegates are added back. */
type ScopedClientBase = Omit<ExtendedClient, AnyModelKey | RawMethod | "$transaction"> & {
  [K in ScopedKey]: ScopedDelegate<ExtendedClient[K]>;
} & {
  [K in ReferenceKey]: ReferenceDelegate<ExtendedClient[K]>;
};

/** Client returned by `scopedDb(storeId)`. */
export interface ScopedDb extends ScopedClientBase {
  $transaction<P extends Prisma.PrismaPromise<unknown>[]>(
    arg: [...P],
    options?: TransactionOptions,
  ): Promise<{ [K in keyof P]: Awaited<P[K]> }>;
  $transaction<R>(fn: (tx: ScopedTransactionClient) => Promise<R>, options?: TransactionOptions): Promise<R>;
}

export type ScopedTransactionClient = Omit<ScopedDb, ITXClientDenyList>;

/** Client confined to one store's rows. See the header comment for exactly what is (and is not) scoped. */
export function scopedDb(storeId: string): ScopedDb {
  if (typeof storeId !== "string" || storeId.length === 0) {
    throw new StoreScopeError("scopedDb requires a non-empty storeId");
  }
  return buildScopedClient(storeId) as unknown as ScopedDb;
}
