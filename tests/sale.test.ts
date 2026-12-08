import { test } from "node:test";
import assert from "node:assert/strict";
import { seed } from "../lib/seed";
import { applyMutation, type Actor } from "../lib/mutations";
import { assignments, availability } from "../lib/rules";
import { shiftDate, type BookingInput, type Snapshot } from "../lib/model";
import { mutationSchema } from "../lib/validation";

const anna: Actor = { name: "Anna Pichler", manager: false };

function line(s: Snapshot, date: string, extra: Partial<BookingInput> = {}) {
  const p = s.products[0];
  const locationId = s.settings.locations[0].id;
  const slot = availability(s, {
    productId: p.id,
    date,
    duration: 120,
    locationId,
    quantity: 1,
  })[0];
  const input: BookingInput = {
    productId: p.id,
    date,
    start: slot.start,
    duration: 120,
    locationId,
    participants: [
      { name: "Mia Sale", age: 9, level: "Beginner", language: "en" },
    ],
    customer: {
      taxCode: "TSTCUS80A01H5D0Z",
      name: "Sale Parent",
      email: "sale-parent@example.com",
      phone: "+390471000111",
      language: "en",
    },
    source: "Walk-in",
    deskPaymentMethod: "Card",
    ...extra,
  };
  return input;
}

test("several lessons are sold together, all or none, and corrected as one", () => {
  const s = seed();
  const day = s.settings.demoDate;
  const items = [line(s, day), line(s, shiftDate(day, 1))];
  assert.ok(mutationSchema.safeParse({ type: "sale", items }).success);
  const customers = s.customers.length;
  const { id } = applyMutation(s, { type: "sale", items }, "sale-1", anna);
  const first = s.reservations.find((r) => r.id === id)!;
  const sold = s.reservations.filter((r) => r.saleId === first.saleId);
  assert.equal(sold.length, 2);
  assert.equal(s.customers.length, customers + 1, "one customer, not two");
  assert.equal(new Set(sold.map((r) => r.customerId)).size, 1);
  // Repeating the same request does not sell twice.
  applyMutation(s, { type: "sale", items }, "sale-1", anna);
  assert.equal(s.reservations.filter((r) => r.saleId === "sale-1").length, 2);

  const payments = s.payments.filter((p) => p.saleId === "sale-1");
  assert.equal(payments.length, 2);
  for (const p of payments) p.operator = anna.name;
  applyMutation(
    s,
    { type: "payment-method", id: payments[0].id, method: "Cash" },
    undefined,
    anna,
  );
  assert.deepEqual(
    payments.map((p) => p.method),
    ["Cash", "Cash"],
  );
});

test("a requested instructor and customer details are recorded", () => {
  const s = seed();
  const day = "2027-02-10";
  const base = line(s, day);
  const instructor = s.instructors.find(
    (i) =>
      i.disciplines.includes("Ski") &&
      !i.blocks.length &&
      !assignments(s, i.id, day).length &&
      i.locations.includes(base.locationId),
  )!;
  s.settings.requiredFields = ["address"];
  s.settings.requirePrivacy = true;
  assert.throws(
    () =>
      applyMutation(s, { type: "booking", input: base }, "no-address", anna),
    /street and town/,
  );
  const { id } = applyMutation(
    s,
    {
      type: "booking",
      input: {
        ...base,
        instructorId: instructor.id,
        requested: true,
        participants: [{ ...base.participants[0], birthYear: 2018 }],
        customer: {
          ...base.customer,
          address: {
            street: "Via Roma 1",
            zip: "39046",
            city: "Ortisei",
            country: "Italia",
          },
          hotel: "Hotel Adler",
          nationality: "Austrian",
          privacy: true,
        },
      },
    },
    "full-details",
    anna,
  );
  const r = s.reservations.find((x) => x.id === id)!;
  assert.equal(r.requested, true);
  assert.equal(r.preferredInstructorId, instructor.id);
  const customer = s.customers.find((c) => c.id === r.customerId)!;
  assert.equal(customer.address?.city, "Ortisei");
  assert.equal(customer.hotel, "Hotel Adler");
  assert.ok(customer.consent?.privacyAt);
  assert.equal(customer.family[0].birthYear, 2018);
  // Editing the profile keeps what only the desk records.
  applyMutation(s, {
    type: "customer",
    customer: {
      id: customer.id,
      name: customer.name,
      email: customer.email,
      phone: customer.phone,
      language: customer.language,
      family: customer.family,
      notes: "",
    },
  });
  assert.equal(
    s.customers.find((c) => c.id === customer.id)?.hotel,
    "Hotel Adler",
  );
});
