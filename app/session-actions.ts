"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/lib/form-state";
import { changePassword } from "@/server/auth/change-password";
import { requireUser } from "@/server/auth/guards";
import { endCookieSession, getCookieSession } from "@/server/auth/session-cookie";
import { errorKeyFor } from "@/server/lib/error-keys";

// Shared by the merchant (my.*) and admin (admin.*) sites; redirects are host-relative.

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(256),
  newPassword: z.string().min(1).max(256),
});

export async function changePasswordAction(formData: FormData): Promise<FormState> {
  const user = await requireUser({ allowMustChange: true });
  const parsed = changePasswordSchema.safeParse({
    currentPassword: formData.get("currentPassword"),
    newPassword: formData.get("newPassword"),
  });
  if (!parsed.success) return { error: "invalid_input" };
  const current = await getCookieSession();
  if (!current) redirect("/login");
  try {
    // Pass the current session id so this session survives; every other session is signed out.
    await changePassword(user.id, parsed.data.currentPassword, parsed.data.newPassword, current.session.id);
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  redirect("/");
}

export async function logoutAction(): Promise<void> {
  await endCookieSession();
  redirect("/login");
}
