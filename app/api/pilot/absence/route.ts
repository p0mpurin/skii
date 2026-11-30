import { z } from "zod";
import { getIdentity } from "@/lib/auth";
import { failure, json, sameOrigin } from "@/lib/http";
import { reportInstructorAbsence } from "@/lib/instructor-absences";
import { repository } from "@/lib/repository";
import { validDate } from "@/lib/rules";

const input = z.object({
  id: z.uuid(),
  date: z.string().refine(validDate),
  hours: z
    .object({
      start: z.number().int().min(0).max(1440),
      end: z.number().int().min(0).max(1440),
    })
    .optional(),
});

export async function POST(request: Request) {
  if (!sameOrigin(request))
    return json({ error: "Request origin is not allowed." }, 403);
  try {
    const actor = await getIdentity();
    if (actor?.role !== "instructor" || !actor.instructorId)
      return json({ error: "Sign in to Ski Pilot first." }, 401);
    const instructorId = actor.instructorId;
    const parsed = input.safeParse(await request.json());
    if (!parsed.success)
      return json({ error: "Choose a date and absence period." }, 400);
    const { id, date, start, end } = await repository.transact((school) =>
      reportInstructorAbsence(school, instructorId, parsed.data),
    );
    return json({ id, date, start, end });
  } catch (error) {
    return failure(error);
  }
}
