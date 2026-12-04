import { getTranslations } from "next-intl/server";

export default async function Page({ params }: PageProps<"/s/[slug]">) {
  const { slug } = await params;
  const t = await getTranslations("sections");
  return (
    <main className="p-4">
      <h1 data-testid="section-name" className="text-2xl font-bold">{t("storefront", { slug })}</h1>
    </main>
  );
}
