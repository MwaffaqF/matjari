import { ComingSoon } from "@/components/dashboard/coming-soon";
import { requireStoreAccess } from "@/server/auth/guards";

export default async function Page() {
  await requireStoreAccess();
  return <ComingSoon section="products" />;
}
