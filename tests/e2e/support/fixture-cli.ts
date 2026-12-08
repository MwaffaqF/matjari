/**
 * Test-state fixtures for the e2e suite, run as a child process (see fixtures.ts) with
 * `tsx --conditions=react-server` so server modules load outside Next.js. Calls the real server
 * functions against the TEST database only.
 *
 * Usage: fixture-cli.ts <command> '<json args>'  → prints one JSON line with the result.
 */
import "dotenv/config";
import { assertTestDatabaseUrl } from "../../setup/test-db-url";

assertTestDatabaseUrl(process.env.DATABASE_URL);

async function main(): Promise<unknown> {
  const [command, rawArgs = "{}"] = process.argv.slice(2);
  const args = JSON.parse(rawArgs) as Record<string, string>;
  const { unscopedDb } = await import("@/server/db/client");
  const { registerOwner } = await import("@/server/auth/signup");
  const { resetPasswordBySupport } = await import("@/server/auth/reset");
  const { submitStoreRequest, approveStoreRequest, rejectStoreRequest } = await import("@/server/stores/requests");

  const adminId = async () =>
    (await unscopedDb.user.findUniqueOrThrow({ where: { email: process.env.SEED_ADMIN_EMAIL } })).id;
  const storeId = async () => (await unscopedDb.store.findUniqueOrThrow({ where: { slug: args.slug } })).id;

  try {
    switch (command) {
      case "owner-with-request": {
        const user = await registerOwner({
          name: args.name,
          identifier: args.identifier,
          password: args.password,
          countryIso: "SY",
        });
        const country = await unscopedDb.country.findUniqueOrThrow({ where: { isoCode: "SY" } });
        const currency = await unscopedDb.currency.findUniqueOrThrow({ where: { code: "SYP" } });
        const store = await submitStoreRequest(user.id, {
          nameAr: args.nameAr,
          slug: args.slug,
          countryId: country.id,
          currencyId: currency.id,
          businessType: "general",
        });
        return { userId: user.id, storeId: store.id };
      }
      case "support-user": {
        const user = await registerOwner({
          name: args.name,
          identifier: args.identifier,
          password: args.password,
          countryIso: "SY",
        });
        await unscopedDb.user.update({ where: { id: user.id }, data: { platformRole: "support" } });
        return { userId: user.id };
      }
      case "admin-user": {
        const user = await registerOwner({ name: args.name, identifier: args.identifier, password: args.password, countryIso: "SY" });
        await unscopedDb.user.update({ where: { id: user.id }, data: { platformRole: "admin" } });
        return { userId: user.id };
      }
      case "approve":
        await approveStoreRequest(await adminId(), await storeId());
        return { ok: true };
      case "reject":
        await rejectStoreRequest(await adminId(), await storeId(), args.reason);
        return { ok: true };
      case "shop": {
        // A product with sizes (41 in stock, 42 sold out), store delivery to the first city and pickup.
        const id = await storeId();
        const owner = (await unscopedDb.storeMember.findFirstOrThrow({ where: { storeId: id, role: "owner" } })).userId;
        const { saveDeliveryMethod } = await import("@/server/stores/delivery");
        const shoes = await unscopedDb.productType.findFirstOrThrow({ where: { key: "shoes" } });
        const city = await unscopedDb.city.findFirstOrThrow({ orderBy: { sortOrder: "asc" } });
        await unscopedDb.store.update({ where: { id }, data: { whatsappNumber: "+963933000111" } });
        const product = await unscopedDb.product.create({
          data: { storeId: id, productTypeId: shoes.id, nameAr: "حذاء رياضي", priceMinor: 100000, status: "active" },
        });
        await unscopedDb.productVariant.createMany({
          data: [
            { storeId: id, productId: product.id, attributeValues: { size: "41" }, stockQuantity: 5 },
            { storeId: id, productId: product.id, attributeValues: { size: "42" }, stockQuantity: 0 },
          ],
        });
        await saveDeliveryMethod(owner, id, { type: "store_delivery", nameAr: "توصيل المتجر", active: true, cities: [{ cityId: city.id, fee: "5000" }] });
        await saveDeliveryMethod(owner, id, { type: "pickup", nameAr: "استلام من المتجر", active: true, cities: [] });
        return { productId: product.id, cityNameAr: city.nameAr };
      }
      case "place-order": {
        // An order for size 41 with pickup, as a customer would place it.
        const id = await storeId();
        const { placeOrder } = await import("@/server/shop/orders");
        const variant = await unscopedDb.productVariant.findFirstOrThrow({ where: { storeId: id, stockQuantity: { gt: 0 } } });
        const pickup = await unscopedDb.deliveryMethod.findFirstOrThrow({ where: { storeId: id, type: "pickup" } });
        const placed = await placeOrder(args.slug, { name: args.name, phone: args.phone, deliveryMethodId: pickup.id, items: [{ productId: variant.productId, variantId: variant.id, qty: 1 }] }, null);
        return { orderNumber: placed.orderNumber };
      }
      case "suspend":
        await unscopedDb.store.update({ where: { id: await storeId() }, data: { status: "suspended" } });
        return { ok: true };
      case "reset-password": {
        const user = await unscopedDb.user.findUniqueOrThrow({ where: { email: args.identifier } });
        return { password: await resetPasswordBySupport(await adminId(), user.id) };
      }
      default:
        throw new Error(`unknown fixture command: ${command}`);
    }
  } finally {
    await unscopedDb.$disconnect();
  }
}

main().then(
  (result) => {
    process.stdout.write(`${JSON.stringify(result)}\n`);
  },
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
