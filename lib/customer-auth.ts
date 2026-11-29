import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import { authConfigured, supabaseAuth } from "./auth";
import { demoMode } from "./repository";

export const customerCookie = "skioffice-customer";
export const customerPortalEnabled = !demoMode && authConfigured;

export const customerEmail = cache(async () => {
  if (!customerPortalEnabled) return null;
  const token = (await cookies()).get(customerCookie)?.value;
  if (!token || token.length > 6000) return null;
  const { data, error } = await supabaseAuth()!.getUser(token);
  return !error && data.user?.email_confirmed_at
    ? (data.user.email?.trim().toLowerCase() ?? null)
    : null;
});
