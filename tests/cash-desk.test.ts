import { test } from "node:test";
import assert from "node:assert/strict";
import { seed } from "../lib/seed";
import { applyMutation, type Actor } from "../lib/mutations";
import { availability } from "../lib/rules";
import {
  accountCredit,
  paymentInfo,
  type BookingInput,
  type Snapshot,
} from "../lib/model";
import { shiftSummary, takingsRows, takingsTotals } from "../lib/takings";
import { customerStatement } from "../lib/statement";

const anna: Actor = { name: "Anna Pichler", manager: false };
const luca: Actor = { name: "Luca Runggaldier", manager: false };

function deskBooking(
  s: Snapshot,
  customerId: string,
  extra: Partial<BookingInput> = {},
): BookingInput {
  const p = s.products[0];
  const locationId = s.settings.locations[0].id;
  const date = s.settings.demoDate;
  const slot = availability(s, {
    productId: p.id,
    date,
    duration: 120,
    locationId,
    quantity: 1,
  })[0];
  const c = s.customers.find((x) => x.id === customerId)!;
  return {
    productId: p.id,
    date,
    start: slot.start,
    duration: 120,
    locationId,
    participants: [
      { name: c.name, age: 30, level: "Beginner", language: "en" },
    ],
    customer: {
      id: c.id,
      name: c.name,
      email: c.email,
      phone: c.phone,
      language: c.language,
    },
    source: "Walk-in",
    deskPaymentMethod: "Cash",
    ...extra,
  };
}

test("a desk discount needs a reason and lowers what is charged", () => {
  const s = seed();
  const customer = s.customers[40];
  assert.throws(
    () =>
      applyMutation(s, {
        type: "booking",
        input: deskBooking(s, customer.id, {
          discount: { cents: 1000, reason: "" },
        }),
      }),
    /why|reason/i,
  );
  const { id } = applyMutation(
    s,
    {
      type: "booking",
      input: deskBooking(s, customer.id, {
        discount: { cents: 1000, reason: "Ski club member" },
      }),
    },
    "discount-test",
    anna,
  );
  const r = s.reservations.find((x) => x.id === id)!;
  assert.equal(r.discount?.cents, 1000);
  assert.equal(r.total, r.discount!.listPrice - 1000);
  assert.equal(paymentInfo(s, r).status, "Paid");
  const row = takingsRows(s, r.date, r.date).find(
    (x) => x.reservationId === id && x.type === "Private",
  )!;
  assert.equal(row.discount, 1000);
  assert.equal(row.note, "Ski club member");
});

test("extras are collected for third parties and kept out of the school's sale", () => {
  const s = seed();
  const customer = s.customers[41];
  const { id } = applyMutation(
    s,
    {
      type: "booking",
      input: deskBooking(s, customer.id, {
        deskPaymentMethod: "Card",
        extras: [{ serviceId: "rental-adult", quantity: 2 }],
      }),
    },
    "extras-test",
    anna,
  );
  const r = s.reservations.find((x) => x.id === id)!;
  assert.equal(paymentInfo(s, r).status, "Paid");
  assert.equal(paymentInfo(s, r).paid, r.total, "extras do not overpay");
  const rows = takingsRows(s, r.date, r.date).filter(
    (x) => x.reservationId === id,
  );
  const third = rows.find((x) => x.account === "Third-party")!;
  assert.equal(third.cents, 7000);
  assert.equal(third.operator, "Anna Pichler");
  const totals = takingsTotals(rows);
  assert.equal(totals.school, r.total);
  assert.equal(totals.thirdParty, 7000);
  assert.equal(totals.total, r.total + 7000);
  assert.throws(
    () =>
      applyMutation(s, {
        type: "booking",
        input: deskBooking(s, customer.id, {
          deskPaymentMethod: "Account credit",
          extras: [{ serviceId: "rental-adult", quantity: 1 }],
        }),
      }),
    /cash, by card or by transfer/,
  );
});

test("correcting a payment method is audited, moves extras along and respects shifts", () => {
  const s = seed();
  const customer = s.customers[42];
  const { id } = applyMutation(
    s,
    {
      type: "booking",
      input: deskBooking(s, customer.id, {
        deskPaymentMethod: "Card",
        extras: [{ serviceId: "shuttle", quantity: 1 }],
      }),
    },
    "method-test",
    anna,
  );
  const payment = s.payments.find((p) => p.reservationId === id)!;
  payment.operator = "Anna Pichler";
  assert.throws(
    () =>
      applyMutation(
        s,
        { type: "payment-method", id: payment.id, method: "Cash" },
        undefined,
        luca,
      ),
    /office manager/,
  );
  applyMutation(
    s,
    { type: "payment-method", id: payment.id, method: "Cash" },
    undefined,
    anna,
  );
  assert.equal(payment.method, "Cash");
  assert.deepEqual(
    payment.changes?.map((c) => [c.from, c.to, c.operator]),
    [["Card", "Cash", "Anna Pichler"]],
  );
  const extra = s.office.cashEntries!.find((e) => e.reservationId === id)!;
  assert.equal(extra.method, "Cash", "the extra changes with the lesson");

  applyMutation(
    s,
    {
      type: "close-shift",
      id: "anna-close",
      operator: "Anna Pichler",
      counted: shiftSummary(s, "Anna Pichler", s.settings.demoDate).expected,
      note: "",
    },
    undefined,
    anna,
  );
  assert.throws(
    () =>
      applyMutation(
        s,
        { type: "payment-method", id: payment.id, method: "Card" },
        undefined,
        anna,
      ),
    /already closed/,
  );
  applyMutation(s, { type: "payment-method", id: payment.id, method: "Card" });
  assert.equal(payment.changes?.length, 2, "the manager can still correct it");
});

test("account credit is held, spent on a booking, returned and shown on the statement", () => {
  const s = seed();
  const customer = s.customers[43];
  applyMutation(
    s,
    {
      type: "cash-entry",
      entry: {
        id: "deposit",
        kind: "Account credit",
        cents: 50000,
        method: "Cash",
        description: "Family lessons",
        customerId: customer.id,
      },
    },
    undefined,
    anna,
  );
  assert.equal(accountCredit(s, customer.id), 50000);
  const { id } = applyMutation(
    s,
    {
      type: "booking",
      input: deskBooking(s, customer.id, {
        deskPaymentMethod: "Account credit",
      }),
    },
    "credit-test",
    anna,
  );
  const r = s.reservations.find((x) => x.id === id)!;
  assert.equal(paymentInfo(s, r).status, "Paid");
  assert.equal(accountCredit(s, customer.id), 50000 - r.total);
  assert.throws(
    () =>
      applyMutation(
        s,
        {
          type: "cash-entry",
          entry: {
            id: "too-much",
            kind: "Credit return",
            cents: 50000,
            method: "Cash",
            description: "",
            customerId: customer.id,
          },
        },
        undefined,
        anna,
      ),
    /greater than/,
  );
  assert.throws(
    () =>
      applyMutation(
        s,
        { type: "delete-cash-entry", id: "deposit" },
        undefined,
        anna,
      ),
    /already been used/,
  );
  const statement = customerStatement(s, customer.id);
  assert.equal(statement.balance, -(50000 - r.total), "the rest is credit");
  // The register shows the deposit as money in and the booking as paid from credit.
  const totals = takingsTotals(
    takingsRows(s, s.settings.demoDate, s.settings.demoDate).filter(
      (row) => row.customerId === customer.id,
    ),
  );
  assert.equal(totals.total, 50000);
  assert.equal(totals.fromCredit, r.total);
});

test("closing a shift compares the count with the register and needs a reason for differences", () => {
  const s = seed();
  const day = s.settings.demoDate;
  applyMutation(
    s,
    {
      type: "cash-entry",
      entry: {
        id: "beanie",
        kind: "Cash entry",
        cents: 500,
        method: "Cash",
        description: "School beanie",
      },
    },
    undefined,
    luca,
  );
  applyMutation(
    s,
    {
      type: "cash-entry",
      entry: {
        id: "paper",
        kind: "Cash entry",
        cents: 200,
        out: true,
        method: "Cash",
        description: "Printer paper",
      },
    },
    undefined,
    luca,
  );
  const open = shiftSummary(s, "Luca Runggaldier", day);
  assert.ok(open.expected.Cash >= 300);
  assert.throws(
    () =>
      applyMutation(
        s,
        {
          type: "close-shift",
          id: "short",
          operator: "Luca Runggaldier",
          counted: { ...open.expected, Cash: open.expected.Cash - 500 },
          note: "",
        },
        undefined,
        luca,
      ),
    /Explain the difference/,
  );
  applyMutation(
    s,
    {
      type: "close-shift",
      id: "short",
      operator: "Someone else",
      counted: { ...open.expected, Cash: open.expected.Cash - 500 },
      note: "Change given twice",
    },
    undefined,
    luca,
  );
  const close = s.office.shiftCloses!.find((c) => c.id === "short")!;
  assert.equal(
    close.operator,
    "Luca Runggaldier",
    "staff close their own shift",
  );
  assert.equal(close.counted.Cash - close.expected.Cash, -500);
  const next = shiftSummary(s, "Luca Runggaldier", day);
  assert.equal(next.rows.length, 0, "a new shift starts empty");
});

test("the demo register stays in order when used early in the morning", (t) => {
  // 07:00 in Rome, before the seeded desk records of the demo day.
  t.mock.timers.enable({
    apis: ["Date"],
    now: Date.parse("2030-06-01T06:00:00Z"),
  });
  const s = seed();
  const day = s.settings.demoDate;
  const before = shiftSummary(s, "Luca Runggaldier", day);
  applyMutation(
    s,
    {
      type: "close-shift",
      id: "early",
      operator: "Luca Runggaldier",
      counted: before.expected,
      note: "",
    },
    undefined,
    luca,
  );
  assert.equal(shiftSummary(s, "Luca Runggaldier", day).rows.length, 0);
  applyMutation(
    s,
    {
      type: "cash-entry",
      entry: {
        id: "early-coffee",
        kind: "Cash entry",
        cents: 300,
        method: "Cash",
        description: "Coffee",
      },
    },
    undefined,
    luca,
  );
  const after = shiftSummary(s, "Luca Runggaldier", day);
  assert.equal(after.rows.length, 1);
  assert.equal(after.expected.Cash, 300);
});
