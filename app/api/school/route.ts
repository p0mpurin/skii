import { NextResponse } from "next/server";
import { repository, durability } from "@/lib/repository";
import { applyMutation } from "@/lib/mutations";
import {
  availability,
  groupSeats,
  requireRule,
  RuleError,
  voucher,
} from "@/lib/rules";
import { mutationSchema, publicBookingSchema } from "@/lib/validation";
import { romeDate, type PublicSchool, type Snapshot } from "@/lib/model";
export const runtime = "nodejs";
const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
function failure(error: unknown) {
  if (error instanceof RuleError) return json({ error: error.message }, 409);
  if (error instanceof SyntaxError)
    return json({ error: "Invalid request body." }, 400);
  console.error(
    "School repository request failed",
    error instanceof Error ? error.message : "Unknown error",
  );
  return json(
    {
      error: "The school service is temporarily unavailable. Please try again.",
    },
    503,
  );
}
function publicSchool(s: Snapshot): PublicSchool {
  const { roles: _, ...settings } = s.settings;
  void _;
  return {
    settings,
    products: s.products,
    courses: s.courses
      .filter(
        (c) =>
          c.published &&
          c.sessions[0].date >= (s.demo ? s.settings.demoDate : romeDate()),
      )
      .map((c) => ({ ...c, seats: groupSeats(s, c) })),
    instructors: s.instructors
      .filter((i) => i.active)
      .map(
        ({
          id,
          name,
          disciplines,
          languages,
          locations,
          specializations,
          color,
        }) => ({
          id,
          name,
          disciplines,
          languages,
          locations,
          specializations,
          color,
        }),
      ),
    demo: s.demo,
  };
}
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const view = url.searchParams.get("view");
    const s = await repository.read();
    if (view === "public") return json(publicSchool(s));
    if (view === "slots") {
      const get = (key: string) => url.searchParams.get(key) ?? "";
      return json(
        availability(s, {
          productId: get("productId"),
          date: get("date"),
          duration: Number(get("duration")),
          locationId: get("locationId"),
          preferredInstructorId: get("preferredInstructorId"),
          quantity: Number(get("quantity") || 1),
        }),
      );
    }
    if (view === "voucher") {
      const token = url.searchParams.get("token");
      const r = token && s.reservations.find((r) => r.voucher === token);
      if (!r) return json({ error: "Voucher not found." }, 404);
      const result = voucher(s, r);
      return json({
        ...result,
        reservation: { ...result.reservation, notes: "", customerId: "" },
      });
    }
    if (!s.demo)
      return json(
        { error: "Administration requires a configured identity provider." },
        403,
      );
    return json({ snapshot: s, durability });
  } catch (error) {
    return failure(error);
  }
}
export async function POST(req: Request) {
  try {
    const origin = req.headers.get("origin");
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    if (origin && new URL(origin).host !== host)
      return json({ error: "Request origin is not allowed." }, 403);
    const payload: unknown = await req.json();
    const online = new URL(req.url).searchParams.get("view") === "public";
    const parsed = online
      ? publicBookingSchema.safeParse(payload)
      : mutationSchema.safeParse(payload);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return json({ error: issue.path.join(".") + " — " + issue.message }, 400);
    }
    const key = req.headers.get("idempotency-key");
    if (
      key &&
      !/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(key)
    )
      return json({ error: "Invalid request identifier." }, 400);
    return await repository.transact((s) => {
      requireRule(
        online || s.demo,
        "Administration requires a configured identity provider.",
      );
      if (online) {
        const input = publicBookingSchema.parse(parsed.data);
        const result = applyMutation(
          s,
          { type: "booking", input: { ...input, source: "Online storefront" } },
          key ?? undefined,
        );
        if (result.voucher)
          result.voucher.reservation = {
            ...result.voucher.reservation,
            notes: "",
            customerId: "",
          };
        return json(result);
      }
      const result = applyMutation(
        s,
        mutationSchema.parse(parsed.data),
        key ?? undefined,
      );
      return json({ ...result, snapshot: s });
    });
  } catch (error) {
    return failure(error);
  }
}
