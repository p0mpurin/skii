import { randomUUID } from "node:crypto";
import type Stripe from "stripe";
import { recordPayment } from "./mutations";
import { queueBooking } from "./communications";
import { requireRule } from "./rules";
import type { Snapshot } from "./model";
import type { CheckoutHold } from "./office-model";

function idOf(object: { id: string } | string | null | undefined) {
  return typeof object === "string" ? object : object?.id;
}

export function attachCheckout(
  s: Snapshot,
  key: string,
  session: Pick<
    Stripe.Checkout.Session,
    | "id"
    | "client_reference_id"
    | "currency"
    | "amount_total"
    | "status"
    | "payment_status"
    | "payment_intent"
    | "metadata"
  >,
) {
  if (session.metadata?.skioffice_checkout !== key) return;
  const hold = s.office.checkouts.find((h) => h.key === key);
  if (!hold) return;
  requireRule(
    (!hold.sessionId || hold.sessionId === session.id) &&
      session.client_reference_id === hold.reservationId,
    "Payment session does not match this reservation.",
  );
  requireRule(
    session.currency === "eur" && session.amount_total === hold.amount.gross,
    "Payment details do not match the booking.",
  );
  const r = s.reservations.find((r) => r.id === hold.reservationId);
  requireRule(r, "Reservation not found.");
  hold.sessionId = session.id;
  if (hold.status === "paid" || hold.status === "expired") return;
  if (session.status === "expired") {
    expireHold(s, hold);
  } else if (
    session.status === "complete" &&
    session.payment_status === "paid"
  ) {
    hold.status = "paid";
    hold.paymentIntent = idOf(session.payment_intent);
    recordPayment(s, r, r.total, "Payment", "Stripe Connect", hold.amount);
    queueBooking(s, r);
  } else {
    hold.status = "open";
  }
}

export function expireHold(s: Snapshot, hold: CheckoutHold) {
  const r = s.reservations.find((r) => r.id === hold.reservationId);
  if (!r || hold.status === "paid" || hold.status === "expired") return;
  hold.status = "expired";
  r.status = "Cancelled";
  s.activity.unshift({
    id: randomUUID(),
    reservationId: r.id,
    title: "Checkout expired",
    detail: r.id,
    at: new Date().toISOString(),
  });
}
