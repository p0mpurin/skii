import { timingSafeEqual } from "node:crypto";
import { getIdentity } from "@/lib/auth";
import { dispatchNotifications } from "@/lib/notification-worker";
import { reconcileCheckouts } from "@/lib/stripe-connect";
import { demoMode } from "@/lib/repository";
import { failure, json, sameOrigin } from "@/lib/http";
export const maxDuration = 60;
function schedulerToken(req: Request) {
  if (!process.env.CRON_SECRET) return false;
  const a = Buffer.from(req.headers.get("authorization") ?? "");
  const b = Buffer.from("Bearer " + process.env.CRON_SECRET);
  return a.length === b.length && timingSafeEqual(a, b);
}
export async function GET(req: Request) {
  if (!schedulerToken(req)) return json({ error: "Unauthorized." }, 401);
  try {
    await reconcileCheckouts();
    return json(await dispatchNotifications());
  } catch (e) {
    return failure(e);
  }
}
export async function POST(req: Request) {
  if (!demoMode || !sameOrigin(req) || (await getIdentity())?.role !== "owner")
    return json({ error: "Unauthorized." }, 401);
  try {
    return json(await dispatchNotifications(true));
  } catch (e) {
    return failure(e);
  }
}
