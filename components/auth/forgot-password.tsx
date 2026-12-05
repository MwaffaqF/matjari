import { getTranslations } from "next-intl/server";
import { getSupportWhatsappUrl } from "@/server/settings/settings";

/** "Forgot password? Contact us on WhatsApp"; plain text when no support number is set. */
export async function ForgotPassword() {
  const [t, url] = await Promise.all([getTranslations("auth"), getSupportWhatsappUrl()]);
  return (
    <p className="text-center text-sm text-muted-foreground">
      {t("forgotPassword")}{" "}
      {url ? (
        <a href={url} target="_blank" rel="noopener noreferrer" className="font-medium text-foreground underline underline-offset-4">
          {t("contactWhatsapp")}
        </a>
      ) : (
        <span>{t("contactWhatsapp")}</span>
      )}
    </p>
  );
}
