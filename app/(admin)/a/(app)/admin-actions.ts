"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/lib/form-state";
import { setAccountActive } from "@/server/admin/accounts";
import { changeStorePlan, reactivateStore, setStoreAddOn, suspendStore } from "@/server/admin/stores";
import { requirePlatformRole } from "@/server/auth/guards";
import { resetPasswordBySupport } from "@/server/auth/reset";
import { errorKeyFor, type ErrorKey } from "@/server/lib/error-keys";
import { requestClientIp } from "@/server/lib/request-ip";

const text = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v.slice(0, 1000) : "";
};

async function run(fn: (adminId: string, ip: string | null) => Promise<unknown>): Promise<FormState> {
  const admin = await requirePlatformRole("admin");
  try {
    await fn(admin.id, await requestClientIp());
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Store actions: admins only (support sees the same screens read-only). */
export async function suspendStoreAction(fd: FormData): Promise<FormState> {
  return run((id, ip) => suspendStore(id, text(fd, "storeId"), text(fd, "reason"), ip));
}
export async function reactivateStoreAction(fd: FormData): Promise<FormState> {
  return run((id, ip) => reactivateStore(id, text(fd, "storeId"), ip));
}
export async function changePlanAction(fd: FormData): Promise<FormState> {
  return run((id, ip) => changeStorePlan(id, text(fd, "storeId"), text(fd, "planId"), ip));
}
export async function setAddOnAction(fd: FormData): Promise<FormState> {
  return run((id, ip) =>
    setStoreAddOn(id, text(fd, "storeId"), { featureKey: text(fd, "featureKey") as never, enabled: text(fd, "enabled") === "1", expiresAt: text(fd, "expiresAt") }, ip),
  );
}
export async function setAccountActiveAction(fd: FormData): Promise<FormState> {
  return run((id, ip) => setAccountActive(id, text(fd, "userId"), text(fd, "active") === "1", ip));
}

/** Support and admins reset a merchant's password; the temporary password is shown once. */
export async function resetPasswordAction(userId: string): Promise<{ password: string } | { error: ErrorKey }> {
  const actor = await requirePlatformRole("support");
  try {
    return { password: await resetPasswordBySupport(actor.id, String(userId).slice(0, 64)) };
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
}
