import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/auth/auth-shell";
import { ForgotPassword } from "@/components/auth/forgot-password";
import { LoginForm } from "@/components/auth/login-form";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentUser } from "@/server/auth/guards";
import { sectionPath } from "@/server/routing/urls";
import { loginAction } from "../actions";

export default async function LoginPage() {
  if (await getCurrentUser("dashboard")) redirect(sectionPath("dashboard", "/"));
  const t = await getTranslations("auth");
  return (
    <AuthShell>
      <Card>
        <CardHeader>
          <CardTitle>{t("loginTitle")}</CardTitle>
        </CardHeader>
        <LoginForm
          action={loginAction}
          footer={
            <div className="flex flex-col gap-3">
              <ForgotPassword />
              <p className="text-center text-sm text-muted-foreground">
                {t("noAccount")}{" "}
                <Link href={sectionPath("dashboard", "/signup")} className="font-medium text-link underline underline-offset-4">
                  {t("signupLink")}
                </Link>
              </p>
            </div>
          }
        />
      </Card>
    </AuthShell>
  );
}
