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
 * LIMITATION - nested relation reads and writes on SCOPED models are NOT scoped. Only the
 * top-level model of a call is rewritten. An `include`/`select` from a scoped row follows its
 * relations unfiltered (e.g. `product.findMany({ include: { productType: { include: { products: true } } } })`
 * or `storeMember` -> `user` -> `memberships` -> `store` would reach other stores' rows), so store
 * code must only include relations that point to its own store's rows. Likewise, in
 *     scopedDb(id).product.create({ data: { ..., images: { create: [{ url }] } } })
 * the nested ProductImage rows get no storeId injected (and `include`/`select` of relations are
 * not filtered). Callers must set `storeId` explicitly on nested rows, or (preferred) create the
 * child rows with their own top-level scoped call. Scoped writes must use scalar foreign keys
 * (`productId`, unchecked input) rather than relation `connect` on the scoped row itself.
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

function assertNoStoreRelation(data: Obj, ctx: Ctx, place: string): void {
  if ("store" in data) fail(ctx, `${place} must not write the store relation; storeId is set by the scope`);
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

function scopeOperation(
  params: { model: string; operation: string; args: unknown; query: unknown },
  storeId: string,
): Promise<unknown> {
  const { model, operation } = params;
  const query = params.query as QueryFn;
  const ctx: Ctx = { storeId, model, operation };
  const args: Obj = isObj(params.args) ? params.args : {};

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
