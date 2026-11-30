import "server-only";
import { createHash, randomUUID } from "node:crypto";
import Stripe from "stripe";
import { repository, demoMode } from "./repository";
import { reserveBooking } from "./mutations";
import { bookingAmounts, type CheckoutHold } from "./office-model";
import { attachCheckout, expireHold } from "./checkout-ledger";
import { requireRule } from "./rules";
import { paymentDay, type BookingInput } from "./model";
import { publicOrigin } from "./http";

const secret = process.env.STRIPE_SECRET_KEY;
const account = process.env.STRIPE_CONNECTED_ACCOUNT_ID;
const endpointSecrets = [
  process.env.STRIPE_WEBHOOK_SECRET,
  process.env.STRIPE_CONNECT_WEBHOOK_SECRET,
].filter((s): s is string => !!s);
const canUseStripe = !!(
  secret &&
  account?.startsWith("acct_") &&
  process.env.STRIPE_WEBHOOK_SECRET &&
  publicOrigin() &&
  (!demoMode ||
    (process.env.SKIOFFICE_STRIPE_TEST === "true" &&
      secret.startsWith("sk_test_")))
);
const stripe = canUseStripe
  ? new Stripe(secret!, { maxNetworkRetries: 2, timeout: 12000 })
  : null;

export function checkoutMode() {
  return stripe
    ? ("stripe" as const)
    : demoMode
      ? ("simulation" as const)
      : ("closed" as const);
}

function idOf(object: { id: string } | string | null | undefined) {
  return typeof object === "string" ? object : object?.id;
}

export async function startCheckout(input: BookingInput, key: string) {
  requireRule(stripe && account, "Online card checkout is unavailable.");
  const origin = publicOrigin()!;
  const fingerprint = createHash("sha256")
    .update(JSON.stringify(input))
    .digest("hex");
  const { hold, reservation } = await repository.transact((s) => {
    const previous = s.office.checkouts.find((h) => h.key === key);
    if (previous) {
      requireRule(
        previous.fingerprint === fingerprint,
        "Start a new checkout for changed booking details.",
      );
      const reservation = s.reservations.find(
        (r) => r.id === previous.reservationId,
      );
      requireRule(reservation, "Reservation not found.");
      requireRule(
        previous.status !== "expired",
        "This checkout has expired. Choose a time again.",
      );
      return { hold: previous, reservation };
    }
    const openHolds = s.office.checkouts.filter(
      (h) =>
        h.email.toLowerCase() === input.customer.email.toLowerCase() &&
        (h.status === "open" || h.status === "starting"),
    );
    requireRule(
      openHolds.length < 2,
      "Complete or cancel your earlier checkout before reserving more lessons.",
    );
    const reservation = reserveBooking(s, input, randomUUID());
    const amount = bookingAmounts(s, reservation, "Stripe");
    requireRule(
      amount.gross >= 50,
      "Card checkout requires a total of at least €0.50.",
    );
    const hold: CheckoutHold = {
      key,
      fingerprint,
      reservationId: reservation.id,
      email: input.customer.email,
      createdAt: new Date().toISOString(),
      expiresAt: Math.floor(Date.now() / 1000) + 31 * 60,
      status: "starting",
      amount,
      account: account!,
    };
    s.office.checkouts.push(hold);
    return { hold, reservation };
  });

  const baseUrl =
    origin + "/checkout-return/" + encodeURIComponent(reservation.voucher);
  if (hold.status === "paid") return baseUrl;
  const session = hold.sessionId
    ? await stripe.checkout.sessions.retrieve(hold.sessionId)
    : await stripe.checkout.sessions.create(
        {
          mode: "payment",
          allowed_payment_method_types: ["card"],
          expires_at: hold.expiresAt,
          customer_email: hold.email,
          client_reference_id: hold.reservationId,
          line_items: [
            {
              quantity: 1,
              price_data: {
                currency: "eur",
                unit_amount: hold.amount.school,
                product_data: { name: "Ski school lesson · " + reservation.id },
              },
            },
            ...(hold.amount.fee
              ? [
                  {
                    quantity: 1,
                    price_data: {
                      currency: "eur",
                      unit_amount: hold.amount.fee,
                      product_data: { name: "SkiOffice booking fee" },
                    },
                  },
                ]
              : []),
          ],
          metadata: { skioffice_checkout: hold.key },
          payment_intent_data: {
            ...(hold.amount.fee
              ? { application_fee_amount: hold.amount.fee }
              : {}),
            transfer_data: { destination: hold.account },
            on_behalf_of: hold.account,
            metadata: { skioffice_checkout: hold.key },
          },
          success_url: baseUrl,
          cancel_url: baseUrl + "?cancelled=1",
        },
        { idempotencyKey: "skioffice-checkout-" + hold.key },
      );

  await repository.transact((s) => attachCheckout(s, hold.key, session));
  return session.url ?? baseUrl;
}

export async function refreshCheckout(token: string, expire = false) {
  const s = await repository.read();
  const r = s.reservations.find((r) => r.voucher === token);
  const hold = r && s.office.checkouts.find((h) => h.reservationId === r.id);
  if (
    !hold ||
    !stripe ||
    !hold.sessionId ||
    (hold.status !== "open" && hold.status !== "starting")
  )
    return;
  let session = await stripe.checkout.sessions.retrieve(hold.sessionId);
  if (expire && session.status === "open") {
    try {
      session = await stripe.checkout.sessions.expire(session.id);
    } catch {
      session = await stripe.checkout.sessions.retrieve(session.id);
    }
  }
  await repository.transact((state) =>
    attachCheckout(state, hold.key, session),
  );
}

export async function reconcileCheckouts() {
  if (!stripe) return;
  const s = await repository.read();
  const stale = s.office.checkouts
    .filter(
      (h) =>
        (h.status === "open" || h.status === "starting") &&
        h.expiresAt * 1000 <= Date.now(),
    )
    .slice(0, 8);
  await Promise.all(
    stale.map(async (h) => {
      const token = s.reservations.find(
        (r) => r.id === h.reservationId,
      )?.voucher;
      if (!token) return;
      try {
        if (h.sessionId) {
          await refreshCheckout(token);
          return;
        }
        if (h.expiresAt * 1000 + 5 * 60000 > Date.now()) return;
        // Stripe may have accepted the request before the application lost its response.
        const sessions = stripe!.checkout.sessions.list({
          created: {
            gte: Math.floor(Date.parse(h.createdAt) / 1000) - 300,
            lte: h.expiresAt,
          },
          limit: 100,
        });
        for await (const session of sessions) {
          if (session.metadata?.skioffice_checkout !== h.key) continue;
          await repository.transact((state) =>
            attachCheckout(state, h.key, session),
          );
          return;
        }
        await repository.transact((state) => {
          const latest = state.office.checkouts.find((x) => x.key === h.key);
          if (latest?.status === "starting" && !latest.sessionId)
            expireHold(state, latest);
        });
      } catch (error) {
        console.error(
          "Checkout reconciliation will retry",
          error instanceof Error ? error.name : "Unknown error",
        );
      }
    }),
  );
}

async function updateRefund(chargeId: string) {
  if (!stripe) return;
  const charge = await stripe.charges.retrieve(chargeId, {
    expand: ["transfer", "application_fee"],
  });
  if (!charge.amount_refunded) return;
  const transfer = typeof charge.transfer === "object" ? charge.transfer : null;
  const fee =
    typeof charge.application_fee === "object" ? charge.application_fee : null;
  const gross = charge.amount_refunded;
  const feeReturned = fee?.amount_refunded ?? 0;
  const school = (transfer?.amount_reversed ?? 0) - feeReturned;
  const paymentIntent = idOf(charge.payment_intent);
  if (!paymentIntent) return;
  await repository.transact((s) => {
    const hold = s.office.checkouts.find(
      (h) => h.paymentIntent === paymentIntent && h.status === "paid",
    );
    if (!hold) return;
    const old = s.payments.filter(
      (p) =>
        p.reservationId === hold.reservationId &&
        p.kind === "Refund" &&
        p.allocation?.provider === "Stripe",
    );
    const grossDelta =
      gross + old.reduce((sum, p) => sum + (p.allocation?.gross ?? 0), 0);
    const feeDelta =
      feeReturned + old.reduce((sum, p) => sum + (p.allocation?.fee ?? 0), 0);
    const schoolDelta = school + old.reduce((sum, p) => sum + p.cents, 0);
    if (!grossDelta && !feeDelta && !schoolDelta) return;
    if (grossDelta < 0 || feeDelta < 0 || schoolDelta + feeDelta < 0) return;
    s.payments.push({
      id: randomUUID(),
      reservationId: hold.reservationId,
      cents: -schoolDelta,
      kind: "Refund",
      method: "Stripe Connect",
      operator: "Online",
      at: new Date().toISOString(),
      businessDate: paymentDay(s),
      allocation: {
        gross: -grossDelta,
        fee: -feeDelta,
        school: -schoolDelta,
        provider: "Stripe",
      },
    });
  });
}

export function stripeEvent(raw: string, signature: string) {
  if (!stripe) return null;
  for (const secret of endpointSecrets) {
    try {
      const event = stripe.webhooks.constructEvent(raw, signature, secret);
      if (
        event.livemode ===
        (process.env.STRIPE_SECRET_KEY?.startsWith("sk_live_") ?? false)
      )
        return event;
    } catch {
      /* Separate signing secrets for platform and connected account events. */
    }
  }
  return null;
}

export async function recordStripeEvent(event: Stripe.Event) {
  if (
    event.type === "checkout.session.expired" ||
    event.type === "checkout.session.completed"
  ) {
    const session = event.data.object;
    const key = session.metadata?.skioffice_checkout;
    if (!event.account && key) {
      await repository.transact((s) => attachCheckout(s, key, session));
    }
  } else if (
    event.type === "payout.created" ||
    event.type === "payout.updated" ||
    event.type === "payout.paid" ||
    event.type === "payout.failed" ||
    event.type === "payout.canceled"
  ) {
    if (!event.account || event.account !== account) return;
    const payout = event.data.object;
    await repository.transact((s) => {
      const previous = s.office.payouts.find((p) => p.id === payout.id);
      if (
        previous &&
        (previous.observedAt > event.created ||
          (previous.observedAt === event.created &&
            ["paid", "failed", "canceled"].includes(previous.status) &&
            !["paid", "failed", "canceled"].includes(payout.status)))
      )
        return;
      const entry = {
        id: payout.id,
        amount: payout.amount,
        currency: payout.currency,
        status: payout.status,
        arrival: new Date(payout.arrival_date * 1000)
          .toISOString()
          .slice(0, 10),
        observedAt: event.created,
      };
      if (previous) Object.assign(previous, entry);
      else s.office.payouts.push(entry);
    });
  } else if (!event.account && event.type === "charge.refunded") {
    await updateRefund(event.data.object.id);
  } else if (
    !event.account &&
    (event.type === "transfer.reversed" ||
      event.type === "application_fee.refunded")
  ) {
    const charge =
      event.type === "transfer.reversed"
        ? idOf(event.data.object.source_transaction)
        : idOf(event.data.object.charge);
    if (charge) await updateRefund(charge);
  }
}
