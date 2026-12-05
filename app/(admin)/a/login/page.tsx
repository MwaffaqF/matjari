import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/login-form";
import { Card, CardHeader } from "@/components/ui/card";
import { getCurrentUser } from "@/server/auth/guards";
import { adminLoginAction } from "../actions";
import { sectionPath } from "@/server/routing/urls";

export default async function AdminLoginPage() {
  const user = await getCurrentUser("admin");
  if (user && user.platformRole !== "none") redirect(sectionPath("admin", "/"));
  const t = await getTranslations();
  return (
    <AuthShell title={t("admin.title")}>
      <Card>
        <CardHeader>
          <h1 data-testid="section-name" className="text-xl font-bold leading-snug">
            {t("auth.adminLoginTitle")}
          </h1>
        </CardHeader>
        <LoginForm action={adminLoginAction} />
      </Card>
    </AuthShell>
  );
}
