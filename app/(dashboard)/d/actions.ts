"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/lib/form-state";
import { requireUser } from "@/server/auth/guards";
import { login } from "@/server/auth/login";
import { createSession } from "@/server/auth/session";
import { setSessionCookie } from "@/server/auth/session-cookie";
import { assertSignupRateLimit, registerOwner } from "@/server/auth/signup";
import { env } from "@/server/env";
import { clientIpFromForwardedFor, hashClientIp } from "@/server/lib/client-ip";
import { errorKeyFor } from "@/server/lib/error-keys";
import { DEFAULT_COUNTRY_ISO } from "@/server/lib/phone";
import { listCountriesWithCurrencies } from "@/server/reference/reference";
import { getOwnedStore } from "@/server/stores/owner";
import { resubmitStoreRequest, submitStoreRequest } from "@/server/stores/requests";
import { checkSlugAvailability, type SlugAvailability } from "@/server/stores/slug-availability";

const text = (formData: FormData, name: string) => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};

const signupSchema = z.object({
  name: z.string().trim().min(1).max(80),
  identifier: z.string().trim().min(1).max(256),
  password: z.string().min(1).max(256),
  countryIso: z.string().trim().length(2),
});

export async function signupAction(formData: FormData): Promise<FormState> {
  const parsed = signupSchema.safeParse({
    name: text(formData, "name"),
    identifier: text(formData, "identifier"),
    password: text(formData, "password"),
    countryIso: text(formData, "countryIso"),
  });
  if (!parsed.success) return { error: "invalid_input" };
  const countries = await listCountriesWithCurrencies();
  if (!countries.some((c) => c.isoCode === parsed.data.countryIso)) return { error: "country_invalid" };

  try {
    const ip = clientIpFromForwardedFor((await headers()).get("x-forwarded-for"), env.TRUSTED_PROXY_HOPS);
    assertSignupRateLimit(ip === null ? null : hashClientIp(ip, env.AUDIT_SALT));
    const user = await registerOwner(parsed.data);
    const { token, expiresAt } = await createSession(user.id);
    await setSessionCookie(token, expiresAt);
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  redirect("/request");
}

const loginSchema = z.object({
  identifier: z.string().trim().min(1).max(256),
  password: z.string().min(1).max(256),
});

export async function loginAction(formData: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse({ identifier: text(formData, "identifier"), password: text(formData, "password") });
  if (!parsed.success) return { error: "invalid_input" };
  try {
    const { token, expiresAt } = await login({ ...parsed.data, countryIso: DEFAULT_COUNTRY_ISO });
    await setSessionCookie(token, expiresAt);
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  // The guards send the user on to /change-password or /request when needed.
  redirect("/");
}

/** Live store-link check for the request form. The owner's own rejected store keeps its link. */
export async function checkSlugAction(slug: string): Promise<SlugAvailability> {
  const user = await requireUser();
  const own = await getOwnedStore(user.id);
  return checkSlugAvailability(String(slug).slice(0, 64), own?.status === "rejected" ? own.id : undefined);
}

export async function submitStoreRequestAction(formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const input = {
    nameAr: text(formData, "nameAr"),
    nameEn: text(formData, "nameEn"),
    slug: text(formData, "slug"),
    countryId: text(formData, "countryId"),
    currencyId: text(formData, "currencyId"),
    businessType: text(formData, "businessType"),
    requestNote: text(formData, "requestNote"),
  };
  try {
    const own = await getOwnedStore(user.id);
    if (own?.status === "rejected") await resubmitStoreRequest(user.id, own.id, input);
    else await submitStoreRequest(user.id, input);
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  redirect("/request");
}
