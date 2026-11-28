import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { cookies } from "next/headers";
import { cache } from "react";
import { createClient, type User } from "@supabase/supabase-js";
import { demoMode } from "./repository";
import { SCHOOL_TENANT, type Identity, type Role } from "./office-model";

export const sessionCookie = "skioffice-session";
const roles: Role[] = ["owner", "scheduler", "finance", "instructor"];
export const authConfigured = !!(
  process.env.SUPABASE_URL && process.env.SUPABASE_PUBLISHABLE_KEY
);

export function supabaseAuth() {
  if (!authConfigured) return null;
  return createClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_PUBLISHABLE_KEY!,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
      global: {
        fetch: (url, init) => fetch(url, { ...init, cache: "no-store" }),
      },
    },
  ).auth;
}
export function identityFromUser(user: User): Identity | null {
  const { skioffice_role, skioffice_tenant, skioffice_instructor_id } =
    user.app_metadata;
  if (!roles.includes(skioffice_role) || skioffice_tenant !== SCHOOL_TENANT)
    return null;
  if (
    skioffice_role === "instructor" &&
    typeof skioffice_instructor_id !== "string"
  )
    return null;
  return {
    id: user.id,
    role: skioffice_role as Role,
    tenant: SCHOOL_TENANT,
    instructorId:
      skioffice_role === "instructor" ? skioffice_instructor_id : undefined,
    name:
      typeof user.user_metadata.name === "string"
        ? user.user_metadata.name.slice(0, 80)
        : undefined,
  };
}
function defaultDemoSecret() {
  if (
    process.env.SKIOFFICE_DEMO_SECRET?.length &&
    process.env.SKIOFFICE_DEMO_SECRET.length >= 32
  ) {
    return Promise.resolve(process.env.SKIOFFICE_DEMO_SECRET);
  }
  if (process.env.VERCEL === "1") return Promise.resolve(null);
  return localSecret();
}
const localSecret = async () => {
  const directory = join(process.cwd(), ".piste");
  const path = join(directory, "skioffice-demo-session");
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  await mkdir(directory, { recursive: true });
  const value = randomBytes(48).toString("base64url");
  try {
    await writeFile(path, value, { flag: "wx", mode: 0o600 });
    return value;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    return readFile(path, "utf8");
  }
};
const demoSecret = cache(defaultDemoSecret);
function signature(value: string, secret: string) {
  return createHmac("sha256", secret).update(value).digest();
}

export async function demoToken(identity: Identity) {
  if (!demoMode) return null;
  const secret = await demoSecret();
  if (!secret) return null;
  const data = Buffer.from(
    JSON.stringify({ ...identity, exp: Date.now() + 8 * 3600000 }),
  ).toString("base64url");
  return "demo." + data + "." + signature(data, secret).toString("base64url");
}
async function demoIdentity(token: string) {
  if (!demoMode) return null;
  const secret = await demoSecret();
  const [, data, mac, extra] = token.split(".");
  if (!secret || !data || !mac || extra) return null;
  const expected = signature(data, secret);
  const supplied = Buffer.from(mac, "base64url");
  if (
    expected.length !== supplied.length ||
    !timingSafeEqual(expected, supplied)
  )
    return null;
  try {
    const { exp, ...actor } = JSON.parse(
      Buffer.from(data, "base64url").toString(),
    ) as Identity & { exp: number };
    return exp > Date.now() &&
      actor.tenant === SCHOOL_TENANT &&
      roles.includes(actor.role)
      ? actor
      : null;
  } catch {
    return null;
  }
}
export const getIdentity = cache(async (): Promise<Identity | null> => {
  const token = (await cookies()).get(sessionCookie)?.value;
  if (!token || token.length > 6000) return null;
  if (token.startsWith("demo.")) return demoIdentity(token);
  if (demoMode) return null;
  const auth = supabaseAuth();
  if (!auth) return null;
  const { data, error } = await auth.getUser(token);
  return !error && data.user ? identityFromUser(data.user) : null;
});

export function cookieOptions(req: Request, maxAge: number) {
  return {
    httpOnly: true,
    secure:
      process.env.VERCEL === "1" ||
      new URL(req.url).protocol === "https:" ||
      req.headers.get("x-forwarded-proto") === "https",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}
