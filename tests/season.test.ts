import { test } from "node:test";
import assert from "node:assert/strict";
import { seed, STRESS } from "../lib/seed";
import { applyMutation } from "../lib/mutations";
import {
  availability,
  readOnlySchedule,
  recommendations,
  schedulingWarning,
} from "../lib/rules";
import {
  active,
  clampDate,
  defaultSeason,
  planningRange,
  type BookingInput,
} from "../lib/model";

test("the default season runs from 1 December to 31 March", () => {
  assert.deepEqual(defaultSeason("2027-01-19"), {
    start: "2026-12-01",
    end: "2027-03-31",
  });
  assert.deepEqual(defaultSeason("2026-11-30"), {
    start: "2026-12-01",
    end: "2027-03-31",
  });
  assert.deepEqual(defaultSeason("2027-04-02"), {
    start: "2026-12-01",
    end: "2027-03-31",
  });
});

test("planning only reaches a few weeks back and stops at the season end", () => {
  const range = planningRange({}, "2027-01-19");
  assert.deepEqual(range, {
    min: "2026-12-29",
    max: "2027-03-31",
    seasonStart: "2026-12-01",
    seasonEnd: "2027-03-31",
  });
  // Early in the season the look-back stops at the opening day.
  assert.equal(planningRange({}, "2026-12-05").min, "2026-12-01");
  // Before opening, staff can still prepare from today.
  assert.equal(planningRange({}, "2026-11-30").min, "2026-11-30");
  assert.equal(
    planningRange({ planningLookbackDays: 7 }, "2027-01-19").min,
    "2027-01-12",
  );
  assert.equal(clampDate("2026-10-01", range), "2026-12-29");
  assert.equal(clampDate("2027-06-01", range), "2027-03-31");
  assert.equal(clampDate("2027-02-01", range), "2027-02-01");
});

test("lessons cannot be booked or moved outside the season", () => {
  const s = seed();
  const p = s.products[0];
  const base: BookingInput = {
    productId: p.id,
    date: "2027-04-12",
    start: 600,
    duration: 120,
    locationId: s.settings.locations[0].id,
    participants: [
      { name: "Late Skier", age: 30, level: "Beginner", language: "en" },
    ],
    customer: {
      taxCode: "TSTCUS80A01H5G0Z",
      name: "Late Booker",
      email: "late@example.com",
      phone: "+390471555000",
      language: "en",
    },
    source: "Telephone",
    deskPaymentMethod: "Cash",
  };
  assert.throws(
    () => applyMutation(s, { type: "booking", input: base }),
    /season/,
  );
  assert.deepEqual(
    availability(s, {
      productId: p.id,
      date: "2027-04-12",
      duration: 120,
      locationId: base.locationId,
      quantity: 1,
    }),
    [],
  );
  const movable = s.reservations.find(
    (r) =>
      r.instructorId &&
      !r.courseId &&
      r.status === "Confirmed" &&
      (r.packageDays ?? 1) === 1,
  )!;
  assert.throws(
    () =>
      applyMutation(s, {
        type: "schedule",
        id: movable.id,
        date: "2027-04-12",
        start: movable.start,
        duration: movable.duration,
        instructorId: movable.instructorId,
      }),
    /season/,
  );
  s.settings.seasonEnd = "2027-04-20";
  assert.ok(
    availability(s, {
      productId: p.id,
      date: "2027-04-12",
      duration: 120,
      locationId: base.locationId,
      quantity: 1,
    }).length > 0,
  );
});

test("the stress-test school is large, consistent and still answers quickly", () => {
  const started = Date.now();
  const s = seed(true, "stress");
  assert.equal(s.instructors.length, STRESS.instructors);
  assert.equal(s.customers.length, STRESS.customers);
  assert.equal(new Set(s.instructors.map((i) => i.name)).size, 150);
  assert.equal(new Set(s.customers.map((c) => c.email)).size, 5000);
  assert.equal(
    new Set(s.reservations.map((r) => r.id)).size,
    s.reservations.length,
  );
  assert.ok(s.reservations.length > 5000);
  assert.equal(s.nextNumber, 1001 + s.reservations.length);
  const today = s.settings.demoDate;
  readOnlySchedule(s);
  // Seeded assignments respect every hard rule; only the queue lacks someone.
  const issues = s.reservations
    .filter((r) => r.date === today)
    .map((r) => schedulingWarning(s, r))
    .filter(Boolean);
  assert.ok(issues.every((issue) => issue === "Needs an instructor"));
  const queue = s.reservations.filter(
    (r) => !r.instructorId && !r.courseId && active(r) && r.date >= today,
  );
  assert.ok(queue.length >= 30);
  assert.ok(queue.some((r) => recommendations(s, r).length > 0));
  assert.ok(Date.now() - started < 5000);
});

test("a demo reset can switch between the standard and stress-test schools", () => {
  const s = seed();
  applyMutation(s, { type: "reset", scale: "stress" });
  assert.equal(s.instructors.length, 150);
  applyMutation(s, { type: "reset" });
  assert.equal(s.instructors.length, 30);
});
