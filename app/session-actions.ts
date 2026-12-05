"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/lib/form-state";
import { changePassword } from "@/server/auth/change-password";
import { requireUser } from "@/server/auth/guards";
import type { AuthSection } from "@/server/auth/session";
import { endCookieSession, getCookieSession } from "@/server/auth/session-cookie";
import { errorKeyFor } from "@/server/lib/error-keys";
import { sectionPath } from "@/server/routing/urls";

// Shared by the merchant dashboard and the admin site. Each section has its own session cookie, so
// each gets its own exported actions; the section is never taken from the client.

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(256),
  newPassword: z.string().min(1).max(256),
});

async function changePasswordIn(section: AuthSection, formData: FormData): Promise<FormState> {
  const user = await requireUser(section, { allowMustChange: true });
  const parsed = changePasswordSchema.safeParse({
    currentPassword: formData.get("currentPassword"),
    newPassword: formData.get("newPassword"),
  });
  if (!parsed.success) return { error: "invalid_input" };
  const current = await getCookieSession(section);
  if (!current) redirect(sectionPath(section, "/login"));
  try {
    // Pass the current session id so this session survives; every other session is signed out.
    await changePassword(user.id, parsed.data.currentPassword, parsed.data.newPassword, current.session.id);
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  redirect(sectionPath(section, "/"));
}

async function logoutFrom(section: AuthSection): Promise<void> {
  await endCookieSession(section);
  redirect(sectionPath(section, "/login"));
}

export async function changeDashboardPasswordAction(formData: FormData): Promise<FormState> {
  return changePasswordIn("dashboard", formData);
}

export async function changeAdminPasswordAction(formData: FormData): Promise<FormState> {
  return changePasswordIn("admin", formData);
}

export async function dashboardLogoutAction(): Promise<void> {
  return logoutFrom("dashboard");
}

export async function adminLogoutAction(): Promise<void> {
  return logoutFrom("admin");
}
