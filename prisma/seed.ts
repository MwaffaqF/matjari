import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type AttributeKind } from "@/generated/prisma/client";
import { hashPassword } from "@/server/auth/password";

type Db = PrismaClient;

const GOVERNORATES: [string, string][] = [
  ["دمشق", "Damascus"],
  ["ريف دمشق", "Rif Dimashq"],
  ["حلب", "Aleppo"],
  ["حمص", "Homs"],
  ["حماة", "Hama"],
  ["اللاذقية", "Latakia"],
  ["طرطوس", "Tartus"],
  ["إدلب", "Idlib"],
  ["دير الزور", "Deir ez-Zor"],
  ["الرقة", "Raqqa"],
  ["الحسكة", "Al-Hasakah"],
  ["درعا", "Daraa"],
  ["السويداء", "As-Suwayda"],
  ["القنيطرة", "Quneitra"],
];

const ADD_ONS: [string, string, string][] = [
  ["extra_staff_accounts", "حسابات موظفين إضافية", "Extra staff accounts"],
  ["remove_matjari_branding", "إزالة شعار متجري", "Remove Matjari branding"],
  ["custom_domain", "نطاق مخصص", "Custom domain"],
  ["whatsapp_order_notifications", "إشعارات الطلبات عبر واتساب", "WhatsApp order notifications"],
  ["advanced_analytics", "تحليلات متقدمة", "Advanced analytics"],
];

type Opt = { value: string; labelAr: string; labelEn: string };
type Attr = {
  key: string;
  labelAr: string;
  labelEn: string;
  kind: AttributeKind;
  isVariant?: boolean;
  options?: Opt[];
};

const COLORS: Opt[] = [
  { value: "black", labelAr: "أسود", labelEn: "Black" },
  { value: "white", labelAr: "أبيض", labelEn: "White" },
  { value: "red", labelAr: "أحمر", labelEn: "Red" },
  { value: "blue", labelAr: "أزرق", labelEn: "Blue" },
  { value: "green", labelAr: "أخضر", labelEn: "Green" },
  { value: "brown", labelAr: "بني", labelEn: "Brown" },
  { value: "gray", labelAr: "رمادي", labelEn: "Gray" },
];
const range = (from: number, to: number): Opt[] =>
  Array.from({ length: to - from + 1 }, (_, i) => String(from + i)).map((v) => ({ value: v, labelAr: v, labelEn: v }));
const LETTER_SIZES: Opt[] = ["XS", "S", "M", "L", "XL", "XXL"].map((v) => ({ value: v, labelAr: v, labelEn: v }));

const color: Attr = { key: "color", labelAr: "اللون", labelEn: "Color", kind: "color", isVariant: true, options: COLORS };
const material: Attr = { key: "material", labelAr: "الخامة", labelEn: "Material", kind: "text" };
const brand: Attr = { key: "brand", labelAr: "العلامة التجارية", labelEn: "Brand", kind: "text" };

const PRODUCT_TYPES: { key: string; nameAr: string; nameEn: string; attributes: Attr[] }[] = [
  {
    key: "shoes",
    nameAr: "أحذية",
    nameEn: "Shoes",
    attributes: [
      { key: "size", labelAr: "المقاس", labelEn: "Size", kind: "select", isVariant: true, options: range(36, 46) },
      color,
      material,
    ],
  },
  {
    key: "clothing",
    nameAr: "ملابس",
    nameEn: "Clothing",
    attributes: [
      { key: "size", labelAr: "المقاس", labelEn: "Size", kind: "select", isVariant: true, options: LETTER_SIZES },
      color,
      material,
    ],
  },
  {
    key: "electronics",
    nameAr: "إلكترونيات",
    nameEn: "Electronics",
    attributes: [
      brand,
      { key: "model", labelAr: "الطراز", labelEn: "Model", kind: "text" },
      { key: "warranty", labelAr: "الضمان", labelEn: "Warranty", kind: "text" },
    ],
  },
  {
    key: "food",
    nameAr: "أغذية وبقالة",
    nameEn: "Food & Groceries",
    attributes: [
      { key: "weight", labelAr: "الوزن", labelEn: "Weight", kind: "text" },
      { key: "expiry_info", labelAr: "معلومات الصلاحية", labelEn: "Expiry info", kind: "text" },
    ],
  },
  {
    key: "cosmetics",
    nameAr: "مستحضرات تجميل",
    nameEn: "Cosmetics",
    attributes: [brand, { key: "volume", labelAr: "الحجم", labelEn: "Volume", kind: "text" }],
  },
  { key: "accessories", nameAr: "إكسسوارات", nameEn: "Accessories", attributes: [color, material] },
  { key: "general", nameAr: "عام", nameEn: "General", attributes: [] },
];

export async function seed(db: Db): Promise<void> {
  const adminEmail = process.env.SEED_ADMIN_EMAIL;
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  if (!adminEmail || !adminPassword) {
    throw new Error("Seeding requires SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD to be set (see .env.example)");
  }

  const syp = await db.currency.upsert({
    where: { code: "SYP" },
    create: {
      code: "SYP", nameAr: "ليرة سورية", nameEn: "Syrian Pound", symbolAr: "ل.س", symbolEn: "SYP",
      decimals: 0, symbolPosition: "after",
    },
    update: {},
  });
  const usd = await db.currency.upsert({
    where: { code: "USD" },
    create: {
      code: "USD", nameAr: "دولار أمريكي", nameEn: "US Dollar", symbolAr: "$", symbolEn: "$",
      decimals: 2, symbolPosition: "before",
    },
    update: {},
  });

  const syria = await db.country.upsert({
    where: { isoCode: "SY" },
    create: { isoCode: "SY", nameAr: "سوريا", nameEn: "Syria", phoneCode: "963", currencies: { connect: [{ id: syp.id }, { id: usd.id }] } },
    update: {},
  });
  // Connect (idempotent) in case the country pre-existed without its currencies.
  await db.country.update({ where: { id: syria.id }, data: { currencies: { connect: [{ id: syp.id }, { id: usd.id }] } } });

  for (const [index, [nameAr, nameEn]] of GOVERNORATES.entries()) {
    await db.city.upsert({
      where: { countryId_nameEn: { countryId: syria.id, nameEn } },
      create: { countryId: syria.id, nameAr, nameEn, sortOrder: index },
      update: {},
    });
  }

  await db.plan.upsert({
    where: { key: "default" },
    create: {
      key: "default", nameAr: "الخطة الأساسية", nameEn: "Basic",
      features: ["offers", "store_info_page"], staffLimit: 1, isDefault: true,
    },
    update: {},
  });

  for (const [featureKey, nameAr, nameEn] of ADD_ONS) {
    await db.addOn.upsert({ where: { featureKey }, create: { featureKey, nameAr, nameEn }, update: {} });
  }

  for (const [typeIndex, type] of PRODUCT_TYPES.entries()) {
    const productType = await db.productType.upsert({
      where: { key: type.key },
      create: { key: type.key, nameAr: type.nameAr, nameEn: type.nameEn, sortOrder: typeIndex },
      update: {},
    });
    for (const [attrIndex, attr] of type.attributes.entries()) {
      // storeId is NULL for platform attributes, so a composite unique cannot be used here.
      const existing = await db.attributeDefinition.findFirst({
        where: { productTypeId: productType.id, storeId: null, key: attr.key },
      });
      if (existing) continue;
      await db.attributeDefinition.create({
        data: {
          productTypeId: productType.id,
          key: attr.key,
          labelAr: attr.labelAr,
          labelEn: attr.labelEn,
          kind: attr.kind,
          options: attr.options ?? [],
          isVariant: attr.isVariant ?? false,
          sortOrder: attrIndex,
        },
      });
    }
  }

  const passwordHash = await hashPassword(adminPassword);
  await db.user.upsert({
    where: { email: adminEmail },
    create: { name: "Admin", email: adminEmail, passwordHash, platformRole: "admin" },
    update: { platformRole: "admin" },
  });

  await db.platformSetting.upsert({
    where: { key: "supportWhatsapp" },
    create: { key: "supportWhatsapp", value: "" },
    update: {},
  });
}

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    await seed(db);
    console.log("Seed complete");
  } finally {
    await db.$disconnect();
  }
}

if (process.argv[1]?.endsWith("seed.ts")) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
