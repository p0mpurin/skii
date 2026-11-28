import { z } from "zod";
import { refreshCheckout } from "@/lib/stripe-connect";
import { failure, json, sameOrigin } from "@/lib/http";
export async function POST(req: Request) {
  if (!sameOrigin(req))
    return json({ error: "Request origin is not allowed." }, 403);
  try {
    const parsed = z.object({ token: z.uuid() }).safeParse(await req.json());
    if (!parsed.success)
      return json({ error: "Invalid booking reference." }, 400);
    await refreshCheckout(parsed.data.token, true);
    return json({ updated: true });
  } catch (e) {
    return failure(e);
  }
}
