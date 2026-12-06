"use server";

import { checkStorage, type StorageCheck } from "@/server/storage/health";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/lib/form-state";
import { requirePlatformRole } from "@/server/auth/guards";
import { login } from "@/server/auth/login";
import { setSessionCookie } from "@/server/auth/session-cookie";
import { errorKeyFor } from "@/server/lib/error-keys";
import { DEFAULT_COUNTRY_ISO } from "@/server/lib/phone";
import { requestClientIp } from "@/server/lib/request-ip";
import { approveStoreRequest, rejectStoreRequest } from "@/server/stores/requests";
import { sectionPath } from "@/server/routing/urls";

const loginSchema = z.object({
  identifier: z.string().trim().min(1).max(256),
  password: z.string().min(1).max(256),
});

export async function adminLoginAction(formData: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse({
    identifier: formData.get("identifier"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { error: "invalid_input" };
  try {
    const { token, expiresAt } = await login({ ...parsed.data, countryIso: DEFAULT_COUNTRY_ISO, requiredRole: "support" });
    await setSessionCookie("admin", token, expiresAt);
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  redirect(sectionPath("admin", "/"));
}

const idSchema = z.string().min(1).max(64);

export async function approveRequestAction(storeId: string): Promise<FormState> {
  const admin = await requirePlatformRole("admin");
  const id = idSchema.safeParse(storeId);
  if (!id.success) return { error: "invalid_input" };
  try {
    await approveStoreRequest(admin.id, id.data, await requestClientIp());
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  refresh();
  return { ok: true };
}

const reasonSchema = z.string().trim().min(1).max(500);

export async function rejectRequestAction(storeId: string, formData: FormData): Promise<FormState> {
  const admin = await requirePlatformRole("admin");
  const id = idSchema.safeParse(storeId);
  if (!id.success) return { error: "invalid_input" };
  const reason = reasonSchema.safeParse(formData.get("reason"));
  if (!reason.success) return { error: "reason_required" };
  try {
    await rejectStoreRequest(admin.id, id.data, reason.data, await requestClientIp());
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  refresh();
  return { ok: true };
}

/** Admin-only end-to-end check of image storage (upload + delete a tiny file). */
export async function checkStorageAction(): Promise<StorageCheck> {
  await requirePlatformRole("admin");
  return checkStorage();
}
