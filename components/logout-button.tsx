import { LogOut } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { logoutAction } from "@/app/session-actions";

export async function LogoutButton({ className }: { className?: string }) {
  const t = await getTranslations("common");
  return (
    <form action={logoutAction} className={className}>
      <Button type="submit" variant="outline" className="w-full">
        <LogOut aria-hidden className="rtl:-scale-x-100" />
        {t("logout")}
      </Button>
    </form>
  );
}
