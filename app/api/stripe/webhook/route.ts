import { after } from "next/server";
import { dispatchNotifications } from "@/lib/notification-worker";
import { recordStripeEvent, stripeEvent } from "@/lib/stripe-connect";
import { failure, json } from "@/lib/http";
export const runtime = "nodejs";
export async function POST(req: Request) {
  const signature = req.headers.get("stripe-signature");
  const event = signature && stripeEvent(await req.text(), signature);
  if (!event)
    return json({ error: "Webhook signature could not be verified." }, 400);
  try {
    await recordStripeEvent(event);
    if (event.type === "checkout.session.completed")
      after(async () => {
        await dispatchNotifications();
      });
    return json({ received: true });
  } catch (error) {
    return failure(error);
  }
}
