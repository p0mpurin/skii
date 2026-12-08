import { test } from "node:test";
import assert from "node:assert/strict";
import { attachCheckout } from "../lib/checkout-ledger";
import { reserveBooking } from "../lib/mutations";
import { bookingAmounts, type CheckoutHold } from "../lib/office-model";
import { seed } from "../lib/seed";
import { paymentInfo, shiftDate, type BookingInput } from "../lib/model";
import { availability } from "../lib/rules";

function setup() {
  const s = seed();
  const date = shiftDate(s.settings.demoDate, 45);
  s.instructors = s.instructors.slice(0, 1);
  s.courses = [];
  const input: BookingInput = {
    productId: s.products[0].id,
    date,
    start: 600,
    duration: 60,
    locationId: s.settings.locations[0].id,
    participants: [
      { name: "New Skier", age: 25, level: "Beginner", language: "en" },
    ],
    customer: {
      taxCode: "TSTCUS80A01H5B0Z",
      name: "Booking Guest",
      email: "charge@example.com",
      phone: "",
      language: "en",
    },
    source: "Online storefront",
    checkout: "Full",
  };
  const r = reserveBooking(s, input, "private-voucher");
  const hold: CheckoutHold = {
    key: "checkout-key",
    fingerprint: "fingerprint",
    reservationId: r.id,
    email: input.customer.email,
    createdAt: new Date().toISOString(),
    expiresAt: 9999999999,
    status: "starting",
    amount: bookingAmounts(s, r, "Stripe"),
    account: "acct_test",
  };
  s.office.checkouts.push(hold);
  const session = {
    id: "cs_test_1",
    client_reference_id: r.id,
    currency: "eur",
    amount_total: hold.amount.gross,
    metadata: { skioffice_checkout: hold.key },
    status: "complete" as const,
    payment_status: "paid" as const,
    payment_intent: "pi_test_1",
  };
  return { s, input, r, hold, session };
}

test("Stripe settlement validates the amount and writes one full charge and notification workflow", () => {
  const { s, r, hold, session } = setup();
  assert.throws(
    () => attachCheckout(s, hold.key, { ...session, amount_total: 100 }),
    /do not match/,
  );
  assert.equal(paymentInfo(s, r).paid, 0);
  assert.equal(s.office.notifications.length, 0);
  attachCheckout(s, hold.key, session);
  attachCheckout(s, hold.key, session);
  assert.equal(hold.status, "paid");
  assert.equal(hold.paymentIntent, "pi_test_1");
  assert.equal(paymentInfo(s, r).entries.length, 1);
  assert.equal(paymentInfo(s, r).paid, r.total);
  assert.equal(paymentInfo(s, r).status, "Paid");
  assert.equal(paymentInfo(s, r).entries[0].allocation?.fee, 150);
  assert.deepEqual(
    s.office.notifications.map((n) => n.kind),
    ["confirmation", "missing-information"],
  );
});

test("unpaid Stripe checkout blocks capacity until confirmed expired", () => {
  const { s, input, r, hold, session } = setup();
  const query = {
    productId: input.productId!,
    date: r.date,
    duration: r.duration,
    locationId: r.locationId,
    quantity: 1,
  };
  assert.ok(!availability(s, query).some((q) => q.start === input.start));
  attachCheckout(s, hold.key, {
    ...session,
    status: "expired",
    payment_status: "unpaid",
    payment_intent: null,
  });
  assert.equal(hold.status, "expired");
  assert.equal(r.status, "Cancelled");
  assert.equal(paymentInfo(s, r).entries.length, 0);
  assert.ok(availability(s, query).some((q) => q.start === input.start));
});
