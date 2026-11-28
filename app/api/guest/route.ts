import { z } from "zod";
import { repository } from "@/lib/repository";
import { allocation, active, languages, levels } from "@/lib/model";
import { isAwaitingCheckout } from "@/lib/office-model";
import { groupEligibility, requireRule } from "@/lib/rules";
import { canMessage, sendMessage, thread } from "@/lib/communications";
import { failure, json, sameOrigin } from "@/lib/http";
const token = z.string().min(8).max(90);
const input = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("message"),
    token,
    id: z.uuid(),
    text: z.string().trim().min(1).max(1600),
  }),
  z.object({
    type: z.literal("details"),
    token,
    phone: z.string().trim().min(6).max(50).optional(),
    people: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(160),
          age: z.number().int().min(3).max(110),
          level: z.enum(levels),
          language: z.enum(languages),
        }),
      )
      .min(1)
      .max(20)
      .optional(),
  }),
]);
export async function GET(req: Request) {
  try {
    const s = await repository.read();
    const key = token.safeParse(new URL(req.url).searchParams.get("token"));
    const r = key.success && s.reservations.find((r) => r.voucher === key.data);
    if (!r || !active(r) || isAwaitingCheckout(s, r.id))
      return json({ error: "Booking not found." }, 404);
    const instructor = allocation(s, r);
    const i = s.instructors.find((x) => x.id === instructor && x.active);
    return json({
      instructor: i?.name ?? null,
      items: i && canMessage(s, r, i.id) ? thread(s, r, i.id) : [],
    });
  } catch (e) {
    return failure(e);
  }
}
export async function POST(req: Request) {
  if (!sameOrigin(req))
    return json({ error: "Request origin is not allowed." }, 403);
  try {
    const parsed = input.safeParse(await req.json());
    if (!parsed.success)
      return json({ error: "Check your booking details and try again." }, 400);
    const data = parsed.data;
    return json(
      await repository.transact((s) => {
        const r = s.reservations.find((r) => r.voucher === data.token);
        requireRule(
          r && active(r) && !isAwaitingCheckout(s, r.id),
          "Booking not found.",
        );
        if (data.type === "message") {
          const instructor = allocation(s, r);
          requireRule(instructor, "An instructor has not been assigned yet.");
          return {
            items: sendMessage(s, r, instructor, "student", data.text, data.id),
          };
        }
        const c = s.customers.find((c) => c.id === r.customerId);
        requireRule(c, "Customer not found.");
        const open = s.office.notifications.filter(
          (n) =>
            n.reservationId === r.id &&
            n.kind === "missing-information" &&
            !n.completedAt &&
            n.status !== "Skipped",
        );
        const requested = new Set(open.flatMap((n) => n.fields ?? []));
        requireRule(
          (data.phone || data.people) &&
            (!data.phone || requested.has("phone")) &&
            (!data.people || requested.has("participants")),
          "The school has not requested those details.",
        );
        if (data.people) {
          requireRule(
            data.people.length === r.participants.length,
            "Keep the same number of participants.",
          );
          const course = s.courses.find((x) => x.id === r.courseId);
          const error = course && groupEligibility(course, data.people);
          requireRule(!error, error || "Check participant details.");
          r.participants = data.people;
        }
        if (data.phone) {
          if (r.contact) r.contact.phone = data.phone;
          else c.phone = data.phone;
        }
        for (const n of open)
          if (
            n.fields?.every((f) =>
              f === "phone" ? !!data.phone : !!data.people,
            )
          )
            n.completedAt = new Date().toISOString();
        return { message: "Details sent to the ski school." };
      }),
    );
  } catch (e) {
    return failure(e);
  }
}
