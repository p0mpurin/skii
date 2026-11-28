import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { dispatchNotifications } from "@/lib/notification-worker";
import { getIdentity } from "@/lib/auth";
import { repository, durability } from "@/lib/repository";
import { applyMutation } from "@/lib/mutations";
import {
  availability,
  groupSeats,
  requireRule,
  customerVoucher,
} from "@/lib/rules";
import { mutationSchema, publicBookingSchema } from "@/lib/validation";
import {
  romeDate,
  type Mutation,
  type PublicSchool,
  type Snapshot,
} from "@/lib/model";
import { isAwaitingCheckout, type Identity } from "@/lib/office-model";
import { checkoutMode, startCheckout } from "@/lib/stripe-connect";
import { failure, json, sameOrigin } from "@/lib/http";

export const runtime = "nodejs";
function publicSchool(s: Snapshot): PublicSchool {
  const { roles: _, legalName: _legal, taxId: _tax, ...settings } = s.settings;
  void _;
  void _legal;
  void _tax;
  const mode = checkoutMode();
  return {
    settings: {
      ...settings,
      demoDate: s.demo ? settings.demoDate : romeDate(),
      publicEnabled: settings.publicEnabled && mode !== "closed",
    },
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
    checkoutMode: mode,
  };
}
function staffSnapshot(s: Snapshot, actor: Identity) {
  // Instructor conversations are only available to their participants.
  return {
    ...s,
    settings: {
      ...s.settings,
      demoDate: s.demo ? s.settings.demoDate : romeDate(),
    },
    office: {
      ...s.office,
      messages: [],
      meetupLocations: [],
      checkouts: s.office.checkouts.map((h) => ({
        ...h,
        email: "",
        fingerprint: "",
        key: "",
      })),
      ...(actor.role === "scheduler" ? { invoices: [], payouts: [] } : {}),
    },
  };
}
function allowed(actor: Identity, mutation: Mutation) {
  if (actor.role === "owner") return true;
  if (actor.role === "finance")
    return mutation.type === "invoice" || mutation.type === "payment";
  return (
    actor.role === "scheduler" &&
    !["invoice", "payment", "settings", "reset"].includes(mutation.type)
  );
}
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const get = (k: string) => url.searchParams.get(k) ?? "";
    const view = get("view");
    if (view === "public" || view === "slots" || view === "voucher") {
      const s = await repository.read();
      if (view === "public") return json(publicSchool(s));
      if (view === "slots")
        return json(
          checkoutMode() === "closed"
            ? []
            : availability(s, {
                productId: get("productId"),
                date: get("date"),
                duration: Number(get("duration")),
                locationId: get("locationId"),
                preferredInstructorId: get("preferredInstructorId"),
                quantity: Number(get("quantity") || 1),
              }),
        );
      const r = s.reservations.find(
        (r) => r.voucher && r.voucher === get("token"),
      );
      if (!r || isAwaitingCheckout(s, r.id))
        return json({ error: "Voucher not found." }, 404);
      return json(customerVoucher(s, r));
    }
    const actor = await getIdentity();
    if (!actor)
      return json({ error: "Sign in to access the school workspace." }, 401);
    if (actor.role === "instructor")
      return json({ error: "Use your Ski Pilot dashboard." }, 403);
    const s = await repository.read();
    return json({ snapshot: staffSnapshot(s, actor), durability });
  } catch (error) {
    return failure(error);
  }
}
export async function POST(req: Request) {
  if (!sameOrigin(req))
    return json({ error: "Request origin is not allowed." }, 403);
  try {
    const online = new URL(req.url).searchParams.get("view") === "public";
    const actor = online ? null : await getIdentity();
    if (!online && !actor)
      return json({ error: "Sign in to access the school workspace." }, 401);
    if (actor?.role === "instructor")
      return json({ error: "Use your Ski Pilot dashboard." }, 403);
    const key = req.headers.get("idempotency-key");
    if (
      key &&
      !/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(key)
    )
      return json({ error: "Invalid request identifier." }, 400);
    const payload: unknown = await req.json();
    if (online) {
      const parsed = publicBookingSchema.safeParse(payload);
      if (!parsed.success)
        return json({ error: parsed.error.issues[0].message }, 400);
      const input = { ...parsed.data, source: "Online storefront" as const };
      const mode = checkoutMode();
      if (mode === "closed")
        return json(
          {
            error: "Online payment is unavailable. Contact the school to book.",
          },
          503,
        );
      if (mode === "stripe") {
        if (!key)
          return json({ error: "A checkout identifier is required." }, 400);
        return json({ redirectUrl: await startCheckout(input, key) });
      }
      const result = await repository.transact((s) => {
        const res = applyMutation(
          s,
          { type: "booking", input },
          key ?? randomUUID(),
        );
        const r = s.reservations.find((r) => r.id === res.id);
        requireRule(r, "Reservation not found.");
        return { ...res, voucher: customerVoucher(s, r) };
      });
      return json(result);
    }
    const parsed = mutationSchema.safeParse(payload);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return json({ error: issue.path.join(".") + " — " + issue.message }, 400);
    }
    if (!actor || !allowed(actor, parsed.data))
      return json({ error: "Your role cannot make this change." }, 403);
    if (
      parsed.data.type === "booking" &&
      parsed.data.input.source === "Online storefront"
    )
      return json({ error: "Select the desk booking source." }, 400);
    const result = await repository.transact((s) => {
      const res = applyMutation(s, parsed.data, key ?? undefined);
      return { ...res, snapshot: staffSnapshot(s, actor) };
    });
    if (
      !result.snapshot.demo &&
      [
        "booking",
        "status",
        "schedule",
        "undo",
        "bulk",
        "request-info",
        "course",
        "move",
      ].includes(parsed.data.type)
    ) {
      after(async () => {
        await dispatchNotifications();
      });
    }
    return json(result);
  } catch (error) {
    return failure(error);
  }
}
