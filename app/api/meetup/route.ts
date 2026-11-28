import { z } from "zod";
import { getIdentity } from "@/lib/auth";
import { repository } from "@/lib/repository";
import { failure, json, sameOrigin } from "@/lib/http";
import { findMeetup, meetupState, shareMeetup, stopMeetup } from "@/lib/meetup";

const lookup = z.union([
  z.object({
    token: z.string().min(8).max(90),
    booking: z.undefined().optional(),
  }),
  z.object({
    booking: z.string().min(1).max(90),
    token: z.undefined().optional(),
  }),
]);
const point = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracy: z.number().min(0).max(100000),
});
const change = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("share"),
    shareId: z.uuid(),
    instructorId: z.string().min(1).max(90),
    point: point.optional(),
  }),
  z.object({ action: z.literal("stop"), shareId: z.uuid() }),
]);

async function access(req: Request) {
  const params = new URL(req.url).searchParams;
  const parsed = lookup.safeParse({
    token: params.get("token") ?? undefined,
    booking: params.get("booking") ?? undefined,
  });
  if (!parsed.success) return null;
  if (parsed.data.token) return { token: parsed.data.token };
  const actor = await getIdentity();
  if (
    actor?.role !== "instructor" ||
    !actor.instructorId ||
    !parsed.data.booking
  )
    return null;
  return {
    reservationId: parsed.data.booking,
    instructorId: actor.instructorId,
  };
}

export async function GET(req: Request) {
  try {
    const credentials = await access(req);
    if (!credentials)
      return json(
        { error: "Open this booking’s private link or sign in to Ski Pilot." },
        401,
      );
    const s = await repository.read();
    const pair = findMeetup(s, credentials);
    return pair
      ? json(meetupState(s, pair))
      : json({ error: "This meet-up is unavailable." }, 404);
  } catch (e) {
    return failure(e);
  }
}

export async function POST(req: Request) {
  if (!sameOrigin(req))
    return json({ error: "Request origin is not allowed." }, 403);
  try {
    const credentials = await access(req);
    if (!credentials)
      return json(
        { error: "Open this booking’s private link or sign in to Ski Pilot." },
        401,
      );
    const parsed = change.safeParse(await req.json());
    if (!parsed.success)
      return json({ error: "Invalid location update." }, 400);
    const requested = parsed.data;
    const result = await repository.transact((s) => {
      const pair = findMeetup(s, credentials);
      if (
        !pair ||
        (requested.action === "share" &&
          requested.instructorId !== pair.instructorId)
      )
        return null;
      return requested.action === "share"
        ? shareMeetup(s, pair, requested.shareId, requested.point)
        : stopMeetup(s, pair, requested.shareId);
    });
    return result
      ? json(result)
      : json({ error: "This meet-up is unavailable." }, 404);
  } catch (e) {
    return failure(e);
  }
}
