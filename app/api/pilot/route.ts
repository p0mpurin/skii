import { z } from "zod";
import { after } from "next/server";
import { dispatchNotifications } from "@/lib/notification-worker";
import { demoMode } from "@/lib/repository";
import { getIdentity } from "@/lib/auth";
import { repository } from "@/lib/repository";
import {
  pilotSchedule,
  setPilotAbsence,
  updatePilotLesson,
  updateTeachingProfile,
} from "@/lib/pilot-model";
import { teachingProfileSchema } from "@/lib/validation";
import { validDate } from "@/lib/rules";
import { romeDate } from "@/lib/model";
import { canMessage, sendMessage, thread } from "@/lib/communications";
import { failure, json, sameOrigin } from "@/lib/http";

const sendSchema = z.object({
  reservationId: z.string().max(90),
  text: z.string().trim().min(1).max(1600),
  id: z.uuid(),
});
export async function GET(req: Request) {
  const actor = await getIdentity();
  if (actor?.role !== "instructor" || !actor.instructorId)
    return json({ error: "Sign in to Ski Pilot first." }, 401);
  try {
    const s = await repository.read();
    const query = new URL(req.url).searchParams;
    const reservationId = query.get("thread");
    if (reservationId) {
      const r = s.reservations.find((r) => r.id === reservationId);
      if (!r || !canMessage(s, r, actor.instructorId))
        return json({ error: "This conversation is unavailable." }, 404);
      return json({ items: thread(s, r, actor.instructorId) });
    }
    const date =
      query.get("date") ?? (s.demo ? s.settings.demoDate : romeDate());
    if (!validDate(date)) return json({ error: "Choose a valid date." }, 400);
    const available = pilotSchedule(s, actor.instructorId, date);
    return available
      ? json(available)
      : json({ error: "Your instructor account is inactive." }, 403);
  } catch (e) {
    return failure(e);
  }
}
export async function POST(req: Request) {
  if (!sameOrigin(req))
    return json({ error: "Request origin is not allowed." }, 403);
  const actor = await getIdentity();
  if (actor?.role !== "instructor" || !actor.instructorId)
    return json({ error: "Sign in to Ski Pilot first." }, 401);
  const instructorId = actor.instructorId;
  try {
    const parsed = sendSchema.safeParse(await req.json());
    if (!parsed.success)
      return json({ error: "Enter a message of up to 1,600 characters." }, 400);
    const { reservationId, text, id } = parsed.data;
    const result = await repository.transact((s) => {
      const r = s.reservations.find((r) => r.id === reservationId);
      if (!r || !canMessage(s, r, instructorId)) return null;
      return sendMessage(s, r, instructorId, "instructor", text, id);
    });
    return result
      ? json({ items: result })
      : json({ error: "This conversation is unavailable." }, 404);
  } catch (e) {
    return failure(e);
  }
}

const attendanceSchema = z.object({
  reservationId: z.string().min(1).max(90),
  sessionId: z.string().min(1).max(90),
  participantId: z.string().min(1).max(130),
  date: z.string().refine(validDate),
  start: z.number().int().min(0).max(1440),
  absent: z.boolean(),
});

const sessionInput = {
  sessionId: z.string().min(1).max(90),
  date: z.string().refine(validDate),
  start: z.number().int().min(0).max(1440),
};
const lessonAction = z.discriminatedUnion("action", [
  z.object({ ...sessionInput, action: z.literal("deliver") }),
  z.object({
    ...sessionInput,
    action: z.literal("extend"),
    duration: z.number().int().min(30).max(480),
  }),
  z.object({
    ...sessionInput,
    action: z.literal("skill"),
    reservationId: z.string().max(90),
    participantId: z.string().max(130),
    skillCode: z.string().max(30),
  }),
]);

export async function PATCH(req: Request) {
  if (!sameOrigin(req))
    return json({ error: "Request origin is not allowed." }, 403);
  try {
    const actor = await getIdentity();
    if (actor?.role !== "instructor" || !actor.instructorId)
      return json({ error: "Sign in to Ski Pilot first." }, 401);
    const instructorId = actor.instructorId;
    const input: unknown = await req.json();
    if (input && typeof input === "object" && "action" in input) {
      const parsed = lessonAction.safeParse(input);
      if (!parsed.success)
        return json({ error: "Choose a valid lesson action." }, 400);
      const result = await repository.transact((s) =>
        updatePilotLesson(s, instructorId, parsed.data),
      );
      if (result && !demoMode && parsed.data.action === "extend")
        after(async () => {
          await dispatchNotifications();
        });
      return result
        ? json(result)
        : json({ error: "This lesson is no longer in your calendar." }, 404);
    }
    const parsed = attendanceSchema.safeParse(input);
    if (!parsed.success)
      return json({ error: "Choose a participant and lesson session." }, 400);
    const result = await repository.transact((s) =>
      setPilotAbsence(s, instructorId, parsed.data),
    );
    return result
      ? json(result)
      : json(
          { error: "This participant is no longer on your lesson roster." },
          404,
        );
  } catch (e) {
    return failure(e);
  }
}

/** An instructor saves their own teaching profile. */
export async function PUT(req: Request) {
  if (!sameOrigin(req))
    return json({ error: "Request origin is not allowed." }, 403);
  try {
    const actor = await getIdentity();
    if (actor?.role !== "instructor" || !actor.instructorId)
      return json({ error: "Sign in to Ski Pilot first." }, 401);
    const instructorId = actor.instructorId;
    const parsed = teachingProfileSchema.safeParse(await req.json());
    if (!parsed.success)
      return json(
        { error: "Choose at least one option in every section." },
        400,
      );
    const input = parsed.data;
    return json(
      await repository.transact((s) =>
        updateTeachingProfile(s, instructorId, {
          ...input,
          preferredLessonIds: input.preferredLessonIds ?? [],
        }),
      ),
    );
  } catch (e) {
    return failure(e);
  }
}
