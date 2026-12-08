import { test } from "node:test";
import assert from "node:assert/strict";
import { seed, upgradeDemoPayments } from "../lib/seed";
import {
  pilotSchedule,
  setPilotAbsence,
  updatePilotLesson,
} from "../lib/pilot-model";
import { mutationSchema } from "../lib/validation";
import { applyMutation } from "../lib/mutations";
import {
  affectedLessons,
  instructorDayStatus,
  replacementOptions,
  reportInstructorAbsence,
} from "../lib/instructor-absences";
import {
  availability,
  conflict,
  groupSeats,
  price,
  recommendations,
  schedulingWarning,
} from "../lib/rules";
import {
  paymentInfo,
  privateSessions,
  shiftDate,
  type BookingInput,
  type Snapshot,
} from "../lib/model";
function privateInput(s: Snapshot): BookingInput {
  const date = s.settings.demoDate;
  const p = s.products[0];
  const locationId = s.settings.locations[0].id;
  const slot = availability(s, {
    productId: p.id,
    date,
    duration: 120,
    locationId,
    quantity: 1,
  })[0];
  return {
    productId: p.id,
    date,
    start: slot.start,
    duration: 120,
    locationId,
    participants: [
      { name: "Demo Skier", age: 32, level: "Beginner", language: "en" },
    ],
    customer: {
      taxCode: "TSTCUS80A01H5C0Z",
      name: "Demo Booker",
      email: "demo-booker@example.com",
      phone: "+390471555123",
      language: "en",
    },
    source: "Online storefront",
    checkout: "Full",
  };
}
test("season seed has 500 searchable customers, 30 instructors and 200 reservations", () => {
  const s = seed();
  assert.equal(s.customers.length, 500);
  assert.equal(new Set(s.customers.map((c) => c.email)).size, 500);
  assert.equal(s.instructors.length, 30);
  assert.equal(s.reservations.length, 200);
  assert.ok(s.courses.some((c) => groupSeats(s, c) === 0));
  assert.ok(
    s.courses.some((c) => groupSeats(s, c) > 0 && groupSeats(s, c) < c.max),
  );
});
test("pricing uses integer cents, duration, extra guests and weekend markup", () => {
  const s = seed();
  const product = s.products[0];
  assert.equal(price(product, 120, 2, "2027-01-19", s.settings), 16200);
  assert.equal(
    price(product, 90, 3, "2027-01-23", { weekendMarkup: 15 }),
    16733,
  );
});
test("full checkout produces an unassigned booking, voucher and ledger atomically", () => {
  const s = seed();
  const input = privateInput(s);
  assert.throws(
    () =>
      applyMutation(s, {
        type: "booking",
        input: { ...input, simulateFailure: true },
      }),
    /declined/,
  );
  assert.equal(s.reservations.length, 200);
  assert.equal(s.customers.length, 500);
  const { id, voucher } = applyMutation(
    s,
    { type: "booking", input },
    "request-one",
  );
  const r = s.reservations.find((r) => r.id === id)!;
  assert.equal(r.instructorId, null);
  assert.equal(r.status, "Pending");
  assert.equal(voucher?.reservation.participants[0].name, "Demo Skier");
  assert.equal(paymentInfo(s, r).paid, 13000);
  assert.equal(paymentInfo(s, r).status, "Paid");
  assert.deepEqual(
    s.payments.find((p) => p.reservationId === r.id)?.allocation,
    { gross: 13150, fee: 150, school: 13000, provider: "Simulation" },
  );
  assert.equal(
    applyMutation(s, { type: "booking", input }, "request-one").id,
    id,
  );
  assert.equal(s.reservations.length, 201);
});
test("ranked suggestions enforce hard constraints and can be edited per reservation", () => {
  const s = seed();
  const input = privateInput(s);
  const { id } = applyMutation(s, {
    type: "booking",
    input: { ...input, date: shiftDate(input.date, 4), requiredLanguage: "en" },
  });
  const r = s.reservations.find((r) => r.id === id)!;
  const matches = recommendations(s, r);
  assert.ok(matches.length >= 3);
  assert.deepEqual(matches, recommendations(s, r));
  assert.ok(
    matches.every(
      (m) =>
        m.instructor.languages.includes("en") &&
        m.instructor.locations.includes(r.locationId) &&
        !conflict(s, m.instructor, r),
    ),
  );
  const requested = matches.at(-1)!.instructor.id;
  assert.equal(
    recommendations(s, { ...r, preferredInstructorId: requested })[0].instructor
      .id,
    requested,
  );
  const choice = matches[0].instructor.id;
  applyMutation(s, {
    type: "schedule",
    id: r.id,
    instructorId: choice,
    date: r.date,
    start: r.start,
    duration: r.duration,
  });
  assert.equal(r.instructorId, choice);
  applyMutation(s, {
    type: "schedule",
    id: r.id,
    instructorId: choice,
    date: r.date,
    start: r.start + 15,
    duration: r.duration,
  });
  assert.equal(r.start, input.start + 15);
});
test("overlapping lessons, working hours and lunch breaks are rejected", () => {
  const s = seed();
  const input = privateInput(s);
  const first = applyMutation(s, {
    type: "booking",
    input: {
      ...input,
      source: "Telephone",
      checkout: undefined,
      deskPaymentMethod: "Cash",
    },
  });
  const r = s.reservations.find((r) => r.id === first.id)!;
  const i = recommendations(s, r)[0].instructor;
  applyMutation(s, {
    type: "schedule",
    id: r.id,
    instructorId: i.id,
    date: r.date,
    start: r.start,
    duration: r.duration,
  });
  const second = applyMutation(s, {
    type: "booking",
    input: {
      ...input,
      source: "Telephone",
      checkout: undefined,
      deskPaymentMethod: "Cash",
    },
  });
  assert.throws(
    () =>
      applyMutation(s, {
        type: "schedule",
        id: second.id!,
        instructorId: i.id,
        date: r.date,
        start: r.start,
        duration: r.duration,
      }),
    /already has a lesson/,
  );
  assert.throws(
    () =>
      applyMutation(s, {
        type: "schedule",
        id: second.id!,
        instructorId: i.id,
        date: r.date,
        start: 720,
        duration: 90,
      }),
    /break/,
  );
  i.shifts = i.shifts.map((sh) => ({ ...sh, end: 930 }));
  assert.throws(
    () =>
      applyMutation(s, {
        type: "schedule",
        id: second.id!,
        instructorId: i.id,
        date: r.date,
        start: 900,
        duration: 60,
      }),
    /outside working hours/,
  );
});
test("absences flag affected bookings and exclude unavailable instructors from alternatives", () => {
  const s = seed();
  const r = s.reservations.find(
    (r) => r.date === s.settings.demoDate && !r.courseId && r.instructorId,
  )!;
  const i = r.instructorId!;
  applyMutation(s, {
    type: "absence",
    instructorId: i,
    block: {
      id: "absence",
      date: r.date,
      start: r.start,
      end: r.start + r.duration,
      reason: "Sick leave",
    },
  });
  assert.match(schedulingWarning(s, r) ?? "", /Sick leave/);
  assert.ok(recommendations(s, r).every((m) => m.instructor.id !== i));
});
test("instructor cards distinguish entire shifts, partial absences and days off", () => {
  const school = seed();
  const day = school.settings.demoDate;
  const instructor = school.instructors[0];
  const block = (id: string, start: number, end: number) => ({
    id,
    date: day,
    start,
    end,
    reason: "Unavailable",
  });
  assert.equal(instructorDayStatus(instructor, day).status, "scheduled");
  instructor.blocks = [block("lunch", 750, 810)];
  assert.equal(instructorDayStatus(instructor, day).status, "scheduled");
  instructor.blocks = [block("partial", 730, 840)];
  assert.deepEqual(instructorDayStatus(instructor, day), {
    status: "partial",
    absent: [
      { start: 730, end: 750 },
      { start: 810, end: 840 },
    ],
  });
  instructor.blocks = [
    block("morning", 540, 750),
    block("afternoon", 810, 990),
  ];
  assert.equal(instructorDayStatus(instructor, day).status, "absent");
  assert.equal(
    instructorDayStatus(instructor, shiftDate(day, 1)).status,
    "scheduled",
  );
  assert.equal(
    instructorDayStatus({ ...instructor, shifts: [] }, day).status,
    "off-duty",
  );
  assert.equal(
    instructorDayStatus({ ...instructor, active: false }, day).status,
    "inactive",
  );
});
test("new group course stops at capacity, releases a seat on cancellation and rejects age mismatches", () => {
  const s = seed();
  const date = shiftDate(s.settings.demoDate, 4);
  const course = {
    ...s.courses[0],
    id: "test-group",
    name: "Children’s demo group",
    instructorId: null,
    min: 1,
    max: 2,
    sessions: [{ id: "test-s1", date, start: 600, duration: 120 }],
  };
  applyMutation(s, { type: "course", course });
  const input = {
    ...privateInput(s),
    productId: undefined,
    courseId: course.id,
    date,
    checkout: "Full" as const,
    participants: [
      {
        name: "Child Guest",
        age: 7,
        level: "Beginner" as const,
        language: "en" as const,
      },
    ],
  };
  assert.throws(
    () =>
      applyMutation(s, {
        type: "booking",
        input: {
          ...input,
          participants: [{ ...input.participants[0], age: 30 }],
        },
      }),
    /must be aged/,
  );
  const r = applyMutation(s, { type: "booking", input });
  applyMutation(s, { type: "booking", input });
  assert.equal(groupSeats(s, course), 0);
  assert.throws(
    () => applyMutation(s, { type: "booking", input }),
    /enough seats/,
  );
  applyMutation(s, { type: "status", id: r.id!, status: "Cancelled" });
  assert.equal(groupSeats(s, course), 1);
});
test("unassigned online requests claim the last instructor slot", () => {
  const s = seed();
  s.instructors = s.instructors.slice(0, 1);
  s.courses = [];
  s.reservations = [];
  s.payments = [];
  const input = privateInput(s);
  applyMutation(s, { type: "booking", input });
  assert.throws(() => applyMutation(s, { type: "booking", input }), /sold out/);
  assert.ok(
    !availability(s, {
      productId: input.productId!,
      date: input.date,
      duration: input.duration,
      locationId: input.locationId,
      quantity: 1,
    }).some((slot) => slot.start === input.start),
  );
});
test("recording a legacy balance requires its full amount and preserves booking status", () => {
  const s = seed();
  const r = s.reservations.find((r) => r.status === "Confirmed")!;
  s.payments = s.payments.filter((p) => p.reservationId !== r.id);
  const due = paymentInfo(s, r).due;
  const count = s.payments.length;
  assert.throws(
    () =>
      applyMutation(s, {
        type: "payment",
        id: r.id,
        cents: 1,
        kind: "Payment",
        method: "Cash",
      }),
    /full outstanding/,
  );
  applyMutation(s, {
    type: "payment",
    id: r.id,
    cents: due,
    kind: "Payment",
    method: "Cash",
  });
  assert.equal(s.payments.length, count + 1);
  assert.equal(paymentInfo(s, r).status, "Paid");
  assert.equal(r.status, "Confirmed");
});

test("demo bookings pay in full upfront and only legacy demo fixtures are repaired", () => {
  const s = seed();
  for (const r of s.reservations.filter((r) => r.status !== "Cancelled")) {
    const payment = paymentInfo(s, r);
    assert.equal(payment.status, "Paid", r.id);
    assert.equal(payment.entries.length, 1, r.id);
    assert.equal(payment.entries[0].at, r.createdAt, r.id);
    assert.ok(payment.entries[0].businessDate <= s.settings.demoDate, r.id);
  }

  const missing = s.reservations.find((r) => r.id === "PS-1002")!;
  const partial = s.reservations.find((r) => r.id === "PS-1058")!;
  s.payments = s.payments.filter((p) => p.reservationId !== missing.id);
  Object.assign(
    s.payments.find((p) => p.reservationId === partial.id)!,
    {
      kind: "Deposit",
      cents: Math.round(partial.total * 0.3),
      allocation: undefined,
    },
  );
  const live = structuredClone(s);
  live.demo = false;
  assert.deepEqual(upgradeDemoPayments(live).payments, s.payments);

  upgradeDemoPayments(s);
  assert.equal(paymentInfo(s, missing).status, "Paid");
  assert.equal(paymentInfo(s, partial).status, "Paid");
  const count = s.payments.length;
  upgradeDemoPayments(s);
  assert.equal(s.payments.length, count);
});

test("fiscal codes are normalized and distinguish people who share a name and email", () => {
  const s = seed();
  const input = privateInput(s);
  let dayOffset = 40;
  function book(taxCode: string) {
    const mutation = mutationSchema.parse({
      type: "booking",
      input: {
        ...input,
        date: shiftDate(input.date, dayOffset++),
        source: "Walk-in",
        deskPaymentMethod: "Cash",
        customer: {
          ...input.customer,
          firstName: "Demo",
          lastName: "Booker",
          taxCode,
        },
      },
    });
    const result = applyMutation(s, mutation);
    return s.reservations.find((booking) => booking.id === result.id)!;
  }
  const first = book("tstgst80a01h501x");
  const second = book("TSTGST80A01H501Y");
  assert.notEqual(first.customerId, second.customerId);
  const customer = s.customers.find(
    (person) => person.id === first.customerId,
  )!;
  assert.equal(customer.taxCode, "TSTGST80A01H501X");
  assert.equal(customer.lastName, "Booker");
  assert.equal(book("TSTGST80A01H501X").customerId, first.customerId);
  assert.equal(
    mutationSchema.safeParse({
      type: "customer",
      customer: { ...customer, taxCode: "broken" },
    }).success,
    false,
  );
});

test("mountaineering bookings enforce configured ages and only suggest instructors for that sport", () => {
  const s = seed();
  const product = s.products.find(
    (p) => p.discipline === "Ski mountaineering",
  )!;
  const date = shiftDate(s.settings.demoDate, 40);
  const locationId = s.settings.locations[0].id;
  const slot = availability(s, {
    productId: product.id,
    date,
    duration: 120,
    locationId,
    quantity: 1,
  })[0];
  assert.ok(slot);
  const input = {
    ...privateInput(s),
    productId: product.id,
    date,
    start: slot.start,
    locationId,
  };
  assert.throws(
    () =>
      applyMutation(s, {
        type: "booking",
        input: {
          ...input,
          participants: [{ ...input.participants[0], age: 12 }],
        },
      }),
    /ages 13/,
  );
  const { id } = applyMutation(s, { type: "booking", input });
  const r = s.reservations.find((r) => r.id === id)!;
  const matches = recommendations(s, r);
  assert.ok(matches.length);
  assert.ok(
    matches.every(({ instructor }) =>
      instructor.disciplines.includes(product.discipline),
    ),
  );
});

test("an absence applies to one participant and session, and follows the current instructor assignment", () => {
  const s = seed();
  const course = s.courses.find(
    (c) =>
      c.published &&
      c.instructorId &&
      c.sessions.length > 1 &&
      s.reservations.some(
        (r) => r.courseId === c.id && r.status === "Confirmed",
      ),
  )!;
  assert.ok(course);
  const r = s.reservations.find(
    (r) => r.courseId === course.id && r.status === "Confirmed",
  )!;
  const [first, second] = course.sessions;
  const instructorId = course.instructorId!;
  const findParticipant = (day: string, sessionId: string) =>
    pilotSchedule(s, instructorId, day)
      ?.lessons.find((lesson) => lesson.id === sessionId)
      ?.parties.find((party) => party.id === r.id)?.people[0];
  const participant = findParticipant(first.date, first.id)!;
  const input = {
    reservationId: r.id,
    sessionId: first.id,
    participantId: participant.id,
    date: first.date,
    start: first.start,
    absent: true,
  };
  const stranger = s.instructors.find(
    (i) => i.id !== instructorId && i.active,
  )!;
  assert.equal(setPilotAbsence(s, stranger.id, input), null);
  assert.equal(
    setPilotAbsence(s, instructorId, { ...input, start: input.start + 15 }),
    null,
  );
  assert.deepEqual(setPilotAbsence(s, instructorId, input), { absent: true });
  assert.equal(findParticipant(first.date, first.id)?.absent, true);
  assert.equal(findParticipant(second.date, second.id)?.absent, false);
  assert.equal(r.status, "Confirmed");
  assert.deepEqual(
    setPilotAbsence(s, instructorId, { ...input, absent: false }),
    { absent: false },
  );
  assert.equal(findParticipant(first.date, first.id)?.absent, false);
  course.instructorId = stranger.id;
  assert.equal(setPilotAbsence(s, instructorId, input), null);
});

test("an automatically assigned private package holds every session and pays delivered hours once", () => {
  const s = seed();
  s.reservations = [];
  s.courses = [];
  s.settings.autoAssign = true;
  const product = s.products[0];
  product.packageDays = 2;
  const input = privateInput(s);
  const instructor = s.instructors[0];
  instructor.preferredLessonIds = [product.id];
  s.instructors = [instructor];
  const { id, voucher } = applyMutation(
    s,
    { type: "booking", input },
    "package-voucher",
  );
  const booking = s.reservations.find((r) => r.id === id)!;
  assert.equal(booking.instructorId, instructor.id);
  assert.equal(voucher?.sessions.length, 2);
  assert.equal(booking.total, 26000);
  const [first, second] = privateSessions(booking);
  assert.ok(
    !availability(s, {
      productId: product.id,
      date: second.date,
      duration: 120,
      locationId: input.locationId,
      quantity: 1,
    }).some((slot) => slot.start === second.start),
  );
  const action = {
    action: "deliver" as const,
    sessionId: first.id,
    date: first.date,
    start: first.start,
  };
  assert.equal(updatePilotLesson(s, "another-instructor", action), null);
  updatePilotLesson(s, instructor.id, action);
  updatePilotLesson(s, instructor.id, action);
  assert.equal(s.office.deliveries?.length, 1);
  assert.equal(s.office.deliveries[0].rate, instructor.hourlyRate);
  assert.notEqual(booking.status, "Completed");
  assert.equal(
    pilotSchedule(s, instructor.id, second.date)?.lessons[0].id,
    second.id,
  );
});

test("prepaid redemption preserves the cash ledger and cancellation releases unused balance", () => {
  const s = seed();
  const input = privateInput(s);
  const credit = {
    id: "ABCD0000000000000001",
    customer: "Gift",
    date: input.date,
    issuedCents: 20000,
    paymentMethod: "Cash" as const,
    reference: "Till 01",
  };
  applyMutation(s, { type: "issue-credit", credit });
  const before = s.payments.length;
  const { id } = applyMutation(s, {
    type: "booking",
    input: { ...input, source: "Walk-in", prepaidCode: credit.id },
  });
  const r = s.reservations.find((r) => r.id === id)!;
  assert.equal(paymentInfo(s, r).status, "Paid");
  assert.equal(s.payments.length, before);
  applyMutation(s, { type: "status", id: r.id, status: "Cancelled" });
  assert.ok(r.prepaid?.releasedAt);
  assert.equal(paymentInfo(s, r).paid, 0);
});

test("a self-reported block is idempotent and office assignment rejects stale or unavailable replacements", () => {
  const school = seed();
  school.reservations = [];
  school.courses = [];
  const input = privateInput(school);
  const { id } = applyMutation(school, { type: "booking", input });
  const booking = school.reservations.find((item) => item.id === id)!;
  const [original, replacement] = recommendations(school, booking);
  assert.ok(replacement);
  applyMutation(school, {
    type: "schedule",
    id: booking.id,
    date: booking.date,
    start: booking.start,
    duration: booking.duration,
    instructorId: original.instructor.id,
  });
  const choice = {
    id: "test-absence",
    date: booking.date,
    hours: { start: booking.start, end: booking.start + booking.duration },
  };
  const report = reportInstructorAbsence(
    school,
    original.instructor.id,
    choice,
  );
  assert.deepEqual(
    reportInstructorAbsence(school, original.instructor.id, choice),
    report,
  );
  assert.equal(school.office.instructorAbsenceReports?.length, 1);
  assert.throws(
    () =>
      reportInstructorAbsence(school, original.instructor.id, {
        ...choice,
        id: "duplicate",
      }),
    /already covers/,
  );
  const [lesson] = affectedLessons(school, report);
  assert.equal(lesson.id, booking.id);
  assert.ok(
    !replacementOptions(school, lesson).some(
      (item) => item.instructor.id === original.instructor.id,
    ),
  );
  const action = {
    type: "replace-absent-instructor" as const,
    reportId: report.id,
    lessonId: lesson.id,
    kind: lesson.kind,
    instructorId: original.instructor.id,
  };
  assert.throws(() => applyMutation(school, action), /no longer available/);
  applyMutation(school, { ...action, instructorId: replacement.instructor.id });
  assert.equal(booking.instructorId, replacement.instructor.id);
  assert.deepEqual(affectedLessons(school, report), []);
  assert.throws(() => applyMutation(school, action), /no longer needs/);
});

test("the paying customer's codice fiscale is required unless the school turns it off", () => {
  const s = seed();
  const product = s.products.find((p) => p.discipline === "Ski")!;
  const input = {
    productId: product.id,
    date: shiftDate(s.settings.demoDate, 30),
    start: 600,
    duration: 60,
    locationId: s.settings.locations[0].id,
    source: "Walk-in" as const,
    deskPaymentMethod: "Cash" as const,
    participants: [
      {
        name: "Fiscal Test",
        age: 30,
        level: "Beginner" as const,
        language: "en" as const,
      },
    ],
    customer: {
      name: "No Code",
      email: "no-code@example.com",
      phone: "+390471000111",
      language: "en" as const,
    },
  };
  assert.throws(
    () => applyMutation(s, mutationSchema.parse({ type: "booking", input })),
    /codice fiscale/,
  );
  // A guest living abroad has none to give.
  const abroad = applyMutation(
    s,
    mutationSchema.parse({
      type: "booking",
      input: {
        ...input,
        customer: {
          ...input.customer,
          email: "abroad@example.com",
          nonResident: true,
        },
      },
    }),
  );
  const guest = s.customers.find(
    (c) => c.id === s.reservations.find((r) => r.id === abroad.id)!.customerId,
  )!;
  assert.equal(guest.nonResident, true);
  assert.equal(guest.taxCode, undefined);
  s.settings.requireTaxCode = false;
  assert.ok(
    applyMutation(s, mutationSchema.parse({ type: "booking", input })).id,
  );
});
