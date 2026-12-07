import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { getLocale } from "next-intl/server";
import { Wordmark } from "@/components/brand/wordmark";
import { BottomNav } from "@/components/dashboard/bottom-nav";
import { SideNav } from "@/components/dashboard/side-nav";
import { PageHeader } from "@/components/page-header";
import { requireStoreAccess } from "@/server/auth/guards";
import { localized } from "@/server/lib/localized";
import { OrderAlerts } from "@/components/dashboard/orders/order-alerts";
import { getNewOrdersState } from "@/server/orders/alerts";
import { sectionPath, sectionPrefix } from "@/server/routing/urls";

/** The dashboard can be added to the home screen as an app (manifest + icons). */
export const metadata: Metadata = {
  manifest: sectionPath("dashboard", "/manifest"),
  appleWebApp: { capable: true, title: "Matjari", statusBarStyle: "default" },
  icons: { apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = { themeColor: "#8e1f35" };

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const { store } = await requireStoreAccess();
  const [locale, alerts] = await Promise.all([getLocale(), getNewOrdersState(store.id)]);
  const newOrders = alerts.count;
  const storeName = localized(store.nameAr, store.nameEn, locale === "en" ? "en" : "ar");
  return (
    <div className="flex min-h-dvh">
      <SideNav storeName={storeName} basePath={sectionPrefix("dashboard")} newOrders={newOrders} />
      <div className="flex min-w-0 flex-1 flex-col">
        <PageHeader>
          <Wordmark className="lg:invisible" />
        </PageHeader>
        <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6 pb-24 lg:pb-6">{children}</main>
      </div>
      <BottomNav basePath={sectionPrefix("dashboard")} newOrders={newOrders} />
      <OrderAlerts basePath={sectionPrefix("dashboard")} initialLatest={alerts.latest?.orderNumber ?? null} initialCount={newOrders} />
    </div>
  );
}
