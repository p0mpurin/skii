import { createHash, randomUUID } from "node:crypto";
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
  readOnlySchedule,
} from "@/lib/rules";
import {
  mutationSchema,
  publicBookingSchema,
  publicCartSchema,
} from "@/lib/validation";
import {
  deskStamp,
  romeDate,
  shiftDate,
  type Mutation,
  type PublicSchool,
  type Snapshot,
} from "@/lib/model";
import { isAwaitingCheckout, type Identity } from "@/lib/office-model";
import { checkoutMode, startCheckout } from "@/lib/stripe-connect";
import { failure, json, sameOrigin } from "@/lib/http";

export const runtime = "nodejs";
function publicSchool(s: Snapshot, partner: boolean): PublicSchool {
  const {
    roles: _,
    legalName: _legal,
    taxId: _tax,
    fiscalAddress: _address,
    ...settings
  } = s.settings;
  void _;
  void _legal;
  void _tax;
  void _address;
  const mode = checkoutMode();
  return {
    settings: {
      ...settings,
      demoDate: s.demo ? settings.demoDate : romeDate(),
      publicEnabled: settings.publicEnabled && mode !== "closed",
    },
    products: s.products.map(({ partnerRate, ...product }) =>
      partner
        ? {
            ...product,
            onlineRate: partnerRate ?? product.base,
            promotion: undefined,
          }
        : product,
    ),
    courses: s.courses
      .filter(
        (c) =>
          c.published &&
          c.sessions[0].date >= (s.demo ? s.settings.demoDate : romeDate()),
      )
      .map(({ partnerRate, ...course }) => ({
        ...course,
        seats: groupSeats(s, course),
        ...(partner
          ? { onlineRate: partnerRate ?? course.price, promotion: undefined }
          : {}),
      })),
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
    instructors:
      actor.role === "scheduler"
        ? s.instructors.map((item) => ({
            ...item,
            hourlyRate: undefined,
            blocks: item.blocks.map((b) => ({ ...b, rate: undefined })),
          }))
        : s.instructors,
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
      ...(actor.role === "scheduler"
        ? {
            invoices: [],
            payouts: [],
            instructorPayments: [],
            prepaidCredits: [],
            smsBroadcasts: [],
            deliveries: s.office.deliveries?.map((item) => ({
              ...item,
              rate: 0,
            })),
          }
        : {}),
    },
  };
}
const roleNames = {
  owner: "Owner",
  scheduler: "Scheduler",
  finance: "Finance",
  instructor: "Instructor",
} as const;
function staffName(actor: Identity) {
  return actor.name?.trim() || roleNames[actor.role];
}
/** Stamp who took each payment or voucher sale created by this request. */
function recordOperator(
  s: Snapshot,
  payments: number,
  credits: number,
  operator: string,
) {
  const at = deskStamp(s);
  for (const p of s.payments.slice(payments)) p.operator ??= operator;
  for (const c of s.office.prepaidCredits?.slice(credits) ?? []) {
    c.operator ??= operator;
    c.at ??= at;
  }
}
function allowed(actor: Identity, mutation: Mutation) {
  if (actor.role === "owner") return true;
  if (actor.role === "finance")
    return [
      "invoice",
      "payment",
      "payment-method",
      "cash-entry",
      "delete-cash-entry",
      "close-shift",
      "instructor-payment",
      "issue-credit",
      "fiscal-reference",
    ].includes(mutation.type);
  return (
    actor.role === "scheduler" &&
    ![
      "invoice",
      "payment",
      "settings",
      "reset",
      "instructor-payment",
      "partner",
      "issue-credit",
      "fiscal-reference",
    ].includes(mutation.type)
  );
}
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const get = (k: string) => url.searchParams.get(k) ?? "";
    const view = get("view");
    if (
      view === "public" ||
      view === "slots" ||
      view === "days" ||
      view === "voucher"
    ) {
      const s = await repository.read();
      const partnerId = get("partner");
      const partner =
        !!partnerId &&
        !!s.office.partners?.some(
          (item) => item.active && item.id === partnerId,
        );
      if (partnerId && !partner && view !== "voucher")
        return json({ error: "This booking partner is unavailable." }, 404);
      if (view === "public") return json(publicSchool(s, partner));
      if (view === "days") {
        // One calendar page: for each day, how many start times are free
        // and the lowest price, so guests see where to click before they do.
        const from = get("from");
        const count = Math.min(42, Math.max(1, Number(get("days")) || 31));
        if (checkoutMode() === "closed" || !/^\d{4}-\d{2}-\d{2}$/.test(from))
          return json([]);
        const schedule = readOnlySchedule(s);
        return json(
          Array.from({ length: count }, (_, n) => {
            const date = shiftDate(from, n);
            const slots = availability(schedule, {
              productId: get("productId"),
              date,
              duration: Number(get("duration")),
              locationId: get("locationId"),
              preferredInstructorId: get("preferredInstructorId"),
              quantity: Number(get("quantity") || 1),
              rateSource: partner ? "Hotel / agency" : undefined,
            });
            return {
              date,
              count: slots.length,
              from: slots.length
                ? Math.min(...slots.map((slot) => slot.price))
                : null,
            };
          }),
        );
      }
      if (view === "slots")
        return json(
          checkoutMode() === "closed"
            ? []
            : availability(readOnlySchedule(s), {
                productId: get("productId"),
                date: get("date"),
                duration: Number(get("duration")),
                locationId: get("locationId"),
                preferredInstructorId: get("preferredInstructorId"),
                quantity: Number(get("quantity") || 1),
                rateSource: partner ? "Hotel / agency" : undefined,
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
    // The office polls this every few seconds. A fingerprint lets an
    // unchanged school answer 304 so the browser skips parsing and redrawing.
    const body = JSON.stringify({
      snapshot: staffSnapshot(s, actor),
      durability,
    });
    const tag =
      '"' +
      createHash("sha1")
        .update(actor.role + "|" + actor.id + "|")
        .update(body)
        .digest("base64url") +
      '"';
    const headers = {
      "Cache-Control": "private, no-cache",
      "Referrer-Policy": "no-referrer",
      ETag: tag,
      Vary: "Cookie",
    };
    if (req.headers.get("if-none-match") === tag)
      return new Response(null, { status: 304, headers });
    return new Response(body, {
      headers: { ...headers, "Content-Type": "application/json" },
    });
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
    if (online && payload && typeof payload === "object" && "cart" in payload) {
      const parsed = publicCartSchema.safeParse(payload);
      if (!parsed.success)
        return json({ error: parsed.error.issues[0].message }, 400);
      const mode = checkoutMode();
      if (mode === "closed")
        return json(
          {
            error: "Online payment is unavailable. Contact the school to book.",
          },
          503,
        );
      if (mode === "stripe")
        return json(
          { error: "Pay for one lesson at a time with card checkout." },
          400,
        );
      const base = key ?? randomUUID();
      // One transaction: a lesson that can no longer be booked stops them all.
      const result = await repository.transact((s) => {
        const vouchers = parsed.data.cart.map((item, n) => {
          const res = applyMutation(
            s,
            {
              type: "booking",
              input: { ...item, source: "Online storefront" as const },
            },
            base + "-" + n,
          );
          const r = s.reservations.find((x) => x.id === res.id);
          requireRule(r, "Reservation not found.");
          return customerVoucher(s, r);
        });
        return { message: "Booking saved", vouchers };
      });
      return json(result);
    }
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
      (parsed.data.type === "booking" &&
        parsed.data.input.source === "Online storefront") ||
      (parsed.data.type === "sale" &&
        parsed.data.items.some((item) => item.source === "Online storefront"))
    )
      return json({ error: "Select the desk booking source." }, 400);
    const result = await repository.transact((s) => {
      const action = parsed.data;
      if (actor.role === "scheduler" && action.type === "instructor") {
        action.instructor.hourlyRate = s.instructors.find(
          (item) => item.id === action.instructor.id,
        )?.hourlyRate;
      }
      const payments = s.payments.length;
      const credits = s.office.prepaidCredits?.length ?? 0;
      const res = applyMutation(s, action, key ?? undefined, {
        name: staffName(actor),
        manager: actor.role === "owner" || actor.role === "finance",
      });
      if (action.type !== "reset")
        recordOperator(s, payments, credits, staffName(actor));
      return { ...res, snapshot: staffSnapshot(s, actor) };
    });
    if (
      !result.snapshot.demo &&
      [
        "booking",
        "sale",
        "status",
        "schedule",
        "assign",
        "request-info",
        "course",
        "move",
        "replace-absent-instructor",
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
