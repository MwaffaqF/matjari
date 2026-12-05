import { getTranslations } from "next-intl/server";
import { ComingSoon } from "@/components/dashboard/coming-soon";
import { LogoutButton } from "@/components/logout-button";
import { Card, CardTitle } from "@/components/ui/card";
import { requireStoreAccess } from "@/server/auth/guards";

export default async function MorePage() {
  const { user } = await requireStoreAccess();
  const t = await getTranslations("dashboard");
  return (
    <div className="flex flex-col gap-6">
      <ComingSoon section="more" />
      <Card>
        <CardTitle className="text-base">{t("account")}</CardTitle>
        <p className="font-medium">{user.name}</p>
        <p dir="ltr" className="self-start text-sm text-muted-foreground">
          {user.email ?? user.phone}
        </p>
        <LogoutButton section="dashboard" />
      </Card>
    </div>
  );
}
