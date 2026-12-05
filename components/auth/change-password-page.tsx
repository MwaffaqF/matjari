import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/auth/auth-shell";
import { ChangePasswordForm } from "@/components/auth/change-password-form";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { changeAdminPasswordAction, changeDashboardPasswordAction } from "@/app/session-actions";
import { requireUser } from "@/server/auth/guards";

/** Change-password screen shared by the merchant and admin sites. */
export async function ChangePasswordPage({ section }: { section: "admin" | "dashboard" }) {
  const user = await requireUser(section, { allowMustChange: true });
  const t = await getTranslations("auth");
  return (
    <AuthShell>
      <Card>
        <CardHeader>
          <CardTitle>
            {t("changePasswordTitle")}
          </CardTitle>
          {user.mustChangePassword ? <CardDescription>{t("changePasswordForced")}</CardDescription> : null}
        </CardHeader>
        <ChangePasswordForm action={section === "admin" ? changeAdminPasswordAction : changeDashboardPasswordAction} />
      </Card>
    </AuthShell>
  );
}
