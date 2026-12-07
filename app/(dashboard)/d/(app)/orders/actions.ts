"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/lib/form-state";
import { requireStoreAccess } from "@/server/auth/guards";
import { errorKeyFor } from "@/server/lib/error-keys";
import { requestClientIp } from "@/server/lib/request-ip";
import { changeOrderStatus } from "@/server/orders/manage";

/** Owner and staff handle orders; the store id always comes from the session. */
export async function changeStatusAction(formData: FormData): Promise<FormState> {
  const { user, store } = await requireStoreAccess();
  const text = (k: string) => {
    const v = formData.get(k);
    return typeof v === "string" ? v : "";
  };
  try {
    await changeOrderStatus(user.id, store.id, text("orderId"), { to: text("to") as never, reason: text("reason") }, await requestClientIp());
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}
