import { z } from "zod";
import { cookieOptions, supabaseAuth } from "@/lib/auth";
import { customerCookie, customerPortalEnabled } from "@/lib/customer-auth";
import { failure, json, sameOrigin } from "@/lib/http";
import { bookingContact } from "@/lib/model";
import { isAwaitingCheckout } from "@/lib/office-model";
import { repository } from "@/lib/repository";

const input = z.object({
  email: z.email().max(160),
  token: z
    .string()
    .regex(/^[0-9]{6,10}$/)
    .optional(),
});
export async function POST(request: Request) {
  if (!sameOrigin(request))
    return json({ error: "Request origin is not allowed." }, 403);
  if (!customerPortalEnabled)
    return json({ error: "Customer sign-in is unavailable." }, 503);
  try {
    const parsed = input.safeParse(await request.json());
    if (!parsed.success)
      return json({ error: "Enter a valid email and verification code." }, 400);
    const email = parsed.data.email.toLowerCase();
    const auth = supabaseAuth()!;
    if (parsed.data.token) {
      const { data, error } = await auth.verifyOtp({
        email,
        token: parsed.data.token,
        type: "email",
      });
      if (error || !data.session || !data.user?.email_confirmed_at)
        return json(
          { error: "This verification code is invalid or expired." },
          401,
        );
      const response = json({ signedIn: true });
      response.cookies.set(
        customerCookie,
        data.session.access_token,
        cookieOptions(request, data.session.expires_in),
      );
      return response;
    }
    const school = await repository.read();
    if (
      school.reservations.some(
        (r) =>
          !isAwaitingCheckout(school, r.id) &&
          bookingContact(school, r)?.email.toLowerCase() === email,
      )
    ) {
      await auth.signInWithOtp({ email });
    }
    return json({ sent: true });
  } catch (error) {
    return failure(error);
  }
}

export async function DELETE(request: Request) {
  if (!sameOrigin(request))
    return json({ error: "Request origin is not allowed." }, 403);
  const response = json({ signedIn: false });
  response.cookies.set(customerCookie, "", cookieOptions(request, 0));
  return response;
}
