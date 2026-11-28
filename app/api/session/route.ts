import { z } from "zod";
import {
  cookieOptions,
  demoToken,
  identityFromUser,
  sessionCookie,
  supabaseAuth,
} from "@/lib/auth";
import { SCHOOL_TENANT, type Identity } from "@/lib/office-model";
import { demoMode, repository } from "@/lib/repository";
import { failure, json, sameOrigin } from "@/lib/http";

const credentials = z.object({
  email: z.email(),
  password: z.string().min(1).max(512),
});
const demoInput = z.object({
  demoRole: z.enum(["owner", "instructor"]),
  instructorId: z.string().max(90).optional(),
});

export async function POST(req: Request) {
  if (!sameOrigin(req))
    return json({ error: "Request origin is not allowed." }, 403);
  try {
    const raw: unknown = await req.json();
    let actor: Identity | null;
    let token: string | null;
    let expiresIn = 8 * 3600;
    if (demoMode) {
      const parsed = demoInput.safeParse(raw);
      if (!parsed.success)
        return json({ error: "Select a demo profile." }, 400);
      if (parsed.data.demoRole === "owner") {
        actor = {
          id: "demo-owner",
          tenant: SCHOOL_TENANT,
          role: "owner",
          name: "Elena Demetz",
        };
      } else {
        const s = await repository.read();
        const person = s.instructors.find(
          (i) => i.id === parsed.data.instructorId && i.active,
        );
        if (!person)
          return json({ error: "Choose an available instructor." }, 400);
        actor = {
          id: "demo-" + person.id,
          tenant: SCHOOL_TENANT,
          role: "instructor",
          instructorId: person.id,
          name: person.name,
        };
      }
      token = await demoToken(actor);
      if (!token)
        return json(
          { error: "Demo sign-in requires a hosted session secret." },
          503,
        );
    } else {
      const parsed = credentials.safeParse(raw);
      const auth = supabaseAuth();
      if (!parsed.success)
        return json({ error: "Enter a valid email and password." }, 400);
      if (!auth) return json({ error: "School sign-in is unavailable." }, 503);
      const { data, error } = await auth.signInWithPassword(parsed.data);
      if (error?.status === 429)
        return json({ error: "Too many attempts. Try again shortly." }, 429);
      if (error || !data.session || !data.user)
        return json({ error: "Email or password is incorrect." }, 401);
      actor = identityFromUser(data.user);
      if (!actor)
        return json({ error: "This account has no school access." }, 403);
      if (actor.role === "instructor") {
        const s = await repository.read();
        if (
          !s.instructors.some((i) => i.id === actor?.instructorId && i.active)
        )
          return json({ error: "This instructor account is inactive." }, 403);
      }
      token = data.session.access_token;
      expiresIn = data.session.expires_in;
    }
    const response = json({
      path: actor.role === "instructor" ? "/instructor" : "/",
    });
    response.cookies.set(sessionCookie, token, cookieOptions(req, expiresIn));
    return response;
  } catch (e) {
    return failure(e);
  }
}
export async function DELETE(req: Request) {
  if (!sameOrigin(req))
    return json({ error: "Request origin is not allowed." }, 403);
  const response = json({ path: "/login" });
  response.cookies.set(sessionCookie, "", cookieOptions(req, 0));
  return response;
}
