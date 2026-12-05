import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/auth/auth-shell";
import { ChangePasswordForm } from "@/components/auth/change-password-form";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { changePasswordAction } from "@/app/session-actions";
import { requireUser } from "@/server/auth/guards";

/** Change-password screen shared by the merchant and admin sites. */
export async function ChangePasswordPage() {
  const user = await requireUser({ allowMustChange: true });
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
        <ChangePasswordForm action={changePasswordAction} />
      </Card>
    </AuthShell>
  );
}
