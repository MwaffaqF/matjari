import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { buttonVariants } from "@/components/ui/button";
import { StorageCheck } from "@/components/admin/storage-check";
import { Card } from "@/components/ui/card";
import { requirePlatformRole } from "@/server/auth/guards";
import { countPendingRequests } from "@/server/stores/requests";
import { sectionPath } from "@/server/routing/urls";
import { checkStorageAction } from "../actions";

export default async function AdminOverview() {
  const admin = await requirePlatformRole("support");
  const [t, pendingCount] = await Promise.all([getTranslations("admin"), countPendingRequests()]);
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">{t("overview")}</h1>
      <Card className="max-w-sm">
        <span className="text-sm text-muted-foreground">{t("pendingCount")}</span>
        <span data-testid="pending-count" className="font-heading text-4xl font-bold tabular-nums">
          {pendingCount}
        </span>
        <Link href={sectionPath("admin", "/requests")} className={buttonVariants({ variant: "outline" })}>
          {t("viewRequests")}
        </Link>
      </Card>
      {admin.platformRole === "admin" ? (
        <Card className="max-w-sm">
          <span className="font-medium">{t("storageCheck")}</span>
          <span className="text-sm text-muted-foreground">{t("storageCheckHint")}</span>
          <StorageCheck action={checkStorageAction} />
        </Card>
      ) : null}
    </section>
  );
}
