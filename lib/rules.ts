import {
  active,
  allocation,
  ageGroups,
  clock,
  weekday,
  romeDate,
  paymentInfo,
  bookingContact,
  type BookingInput,
  type Course,
  type Instructor,
  type Product,
  type Reservation,
  type Settings,
  type Snapshot,
  type Window,
  type Person,
  type Voucher,
  type Session,
} from "./model";

export class RuleError extends Error {}
export function requireRule(
  condition: unknown,
  message: string,
): asserts condition {
  if (!condition) throw new RuleError(message);
}
export function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T12:00:00Z");
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}
export const overlaps = (a: Window, b: Window) =>
  a.start < b.end && b.start < a.end;
export const windowOf = (slot: {
  start: number;
  duration: number;
}): Window => ({ start: slot.start, end: slot.start + slot.duration });
export function price(
  product: Product,
  duration: number,
  people: number,
  date: string,
  settings: Pick<Settings, "weekendMarkup">,
) {
  const factor = [0, 6].includes(weekday(date))
    ? 100 + settings.weekendMarkup
    : 100;
  return Math.round(
    ((product.base + product.additional * (people - 1)) * duration * factor) /
      6000,
  );
}
export function groupSeats(s: Snapshot, c: Course) {
  return Math.max(
    0,
    c.max -
      s.reservations.reduce(
        (n, r) =>
          n + (r.courseId === c.id && active(r) ? r.participants.length : 0),
        0,
      ),
  );
}
export function productAgeIssue(product: Product, people: Person[]) {
  const min = product.minAge ?? 3;
  const max = product.maxAge ?? 110;
  if (people.some((person) => person.age < min || person.age > max))
    return `This lesson is for ages ${min}–${max}.`;
  return null;
}

export function groupEligibility(c: Course, people: Person[]) {
  const mismatch = people.find(
    (p) => p.age < c.minAge || p.age > c.maxAge || p.level !== c.level,
  );
  return mismatch
    ? `${mismatch.name || "A participant"} must be aged ${c.minAge}–${c.maxAge} and at ${c.level.toLowerCase()} level for this course.`
    : null;
}
type Lesson = Pick<
  Reservation,
  | "id"
  | "discipline"
  | "locationId"
  | "date"
  | "start"
  | "duration"
  | "productId"
  | "participants"
  | "requiredLanguage"
> & { qualification?: string };
export function assignments(
  s: Snapshot,
  instructorId: string,
  date: string,
  ignoreId?: string,
) {
  return [
    ...s.reservations.filter(
      (r) =>
        r.instructorId === instructorId &&
        !r.courseId &&
        r.date === date &&
        active(r) &&
        r.id !== ignoreId,
    ),
    ...s.courses
      .filter(
        (c) =>
          c.instructorId === instructorId && c.published && c.id !== ignoreId,
      )
      .flatMap((c) =>
        c.sessions
          .filter((slot) => slot.date === date)
          .map((slot) => ({ ...slot, id: c.id })),
      ),
  ];
}
export function conflict(s: Snapshot, i: Instructor, l: Lesson) {
  const w = windowOf(l);
  if (!i.active) return "This instructor is deactivated.";
  if (!i.disciplines.includes(l.discipline))
    return `${i.name} does not teach ${l.discipline.toLowerCase()}.`;
  if (!i.locations.includes(l.locationId))
    return `${i.name} does not work at this location.`;
  if (l.requiredLanguage && !i.languages.includes(l.requiredLanguage))
    return `${i.name} does not speak the required language.`;
  const q =
    l.qualification ??
    s.products.find((p) => p.id === l.productId)?.qualification;
  if (q && !i.qualifications.includes(q))
    return `${i.name} is missing the ${q} qualification.`;
  const shift = i.shifts.find((sh) => sh.weekday === weekday(l.date));
  if (!shift || w.start < shift.start || w.end > shift.end)
    return `${i.name} is outside working hours at ${clock(w.start)}–${clock(w.end)}.`;
  if (shift.breaks.some((b) => overlaps(b, w)))
    return `${i.name} has a scheduled break during this lesson.`;
  const absence = i.blocks.find((b) => b.date === l.date && overlaps(b, w));
  if (absence) return `${i.name} is unavailable (${absence.reason}).`;
  const booked = assignments(s, i.id, l.date, l.id).find((a) =>
    overlaps(windowOf(a), w),
  );
  if (booked)
    return `${i.name} already has a lesson at ${clock(booked.start)}–${clock(booked.start + booked.duration)}.`;
  return null;
}
export function courseLesson(c: Course, slot: Session): Lesson {
  return {
    ...slot,
    id: c.id,
    discipline: c.discipline,
    locationId: c.locationId,
    requiredLanguage: c.language,
    productId: null,
    qualification: c.qualification,
    participants: [],
  };
}
export function schedulingWarning(s: Snapshot, r: Reservation) {
  if (!active(r) || r.status === "Completed") return null;
  const i = s.instructors.find((i) => i.id === allocation(s, r));
  if (!i) return "Needs an instructor";
  const c = s.courses.find((c) => c.id === r.courseId);
  return c
    ? (c.sessions
        .map((slot) => conflict(s, i, courseLesson(c, slot)))
        .find(Boolean) ?? null)
    : conflict(s, i, r);
}
export function recommendations(s: Snapshot, r: Reservation) {
  const course = s.courses.find((c) => c.id === r.courseId);
  const people = r.participants;
  return s.instructors
    .flatMap((i) => {
      if (
        course
          ? course.sessions.some((slot) =>
              conflict(s, i, courseLesson(course, slot)),
            )
          : conflict(s, i, r)
      )
        return [];
      let score = 0;
      const reasons: string[] = [];
      if (i.id === r.preferredInstructorId) {
        score += 45;
        reasons.push("Requested instructor");
      }
      if (
        people.length &&
        people.every((p) => i.languages.includes(p.language))
      ) {
        score += 28;
        reasons.push("Speaks every participant’s preferred language");
      }
      if (
        people.length &&
        people.every((p) =>
          i.ageGroups.includes(ageGroups[p.age < 13 ? 0 : p.age < 18 ? 1 : 2]),
        )
      ) {
        score += 14;
        reasons.push("Works with this age group");
      }
      if (people.length && people.every((p) => i.levels.includes(p.level))) {
        score += 12;
        reasons.push("Teaches this skill level");
      }
      if (
        r.customerId &&
        s.reservations.some(
          (previous) =>
            previous.id !== r.id &&
            previous.customerId === r.customerId &&
            previous.date <= r.date &&
            active(previous) &&
            allocation(s, previous) === i.id,
        )
      ) {
        score += 18;
        reasons.push("Has taught this customer before");
      }
      const lessons = assignments(s, i.id, r.date, r.id);
      const load = lessons.reduce((sum, slot) => sum + slot.duration, 0);
      score += Math.max(0, 12 - load / 30);
      const adjacent = lessons.find(
        (slot) =>
          slot.start + slot.duration === r.start ||
          r.start + r.duration === slot.start,
      );
      if (adjacent) {
        score += 8;
        reasons.push("Fits next to an existing lesson");
      }
      if (load === 0) reasons.push("Clear schedule that day");
      return [{ instructor: i, score: Math.round(score), reasons, load }];
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.instructor.name.localeCompare(b.instructor.name) ||
        a.instructor.id.localeCompare(b.instructor.id),
    );
}
function privateWindow(
  s: Snapshot,
  p: Product,
  date: string,
  start: number,
  duration: number,
  allowCustom = false,
) {
  requireRule(validDate(date), "Choose a valid lesson date.");
  requireRule(
    Number.isInteger(start) && start % 15 === 0,
    "Choose a start time on a 15-minute boundary.",
  );
  const validDuration =
    p.durations.includes(duration) ||
    (allowCustom &&
      Number.isInteger(duration) &&
      duration >= 30 &&
      duration % 15 === 0);
  requireRule(validDuration, "Choose a supported lesson duration.");
  requireRule(
    start >= Math.max(p.earliest, s.settings.open) &&
      start + duration <= Math.min(p.latest, s.settings.close),
    "This lesson is outside school or product hours.",
  );
}
export function fromBooking(
  s: Snapshot,
  input: BookingInput,
  id: string,
  token: string,
  createdAt: string,
): Reservation {
  const c = s.courses.find((c) => c.id === input.courseId);
  const p = s.products.find((p) => p.id === input.productId);
  requireRule(
    !!c !== !!p && (!input.courseId || !!c) && (!input.productId || !!p),
    "Choose a lesson or course.",
  );
  requireRule(
    input.participants.length > 0 && input.participants.length <= 20,
    "Enter at least one participant.",
  );
  const online = input.source === "Online storefront";
  requireRule(!online || s.settings.publicEnabled, "Online booking is closed.");
  const date = c?.sessions[0].date ?? input.date;
  requireRule(
    !online || date >= (s.demo ? s.settings.demoDate : romeDate()),
    "Choose an upcoming date.",
  );
  const locationId = c?.locationId ?? input.locationId;
  requireRule(
    s.settings.locations.some((l) => l.id === locationId),
    "Choose a meeting location.",
  );
  if (c) {
    requireRule(c.published, "This course is not open for booking.");
    requireRule(
      groupSeats(s, c) >= input.participants.length,
      "This group course does not have enough seats.",
    );
    requireRule(
      !groupEligibility(c, input.participants),
      groupEligibility(c, input.participants) ?? "Invalid participant.",
    );
  }
  if (p) {
    privateWindow(s, p, date, input.start, input.duration);
    const ageIssue = productAgeIssue(p, input.participants);
    requireRule(!ageIssue, ageIssue ?? "Check participant ages.");
    requireRule(
      input.participants.length <= p.maxParticipants,
      `This lesson supports up to ${p.maxParticipants} participants.`,
    );
  }
  const r: Reservation = {
    id,
    voucher: token,
    customerId: input.customer.id ?? "",
    date,
    start: c?.sessions[0].start ?? input.start,
    duration: c?.sessions[0].duration ?? input.duration,
    discipline: c?.discipline ?? p!.discipline,
    courseId: c?.id ?? null,
    productId: p?.id ?? null,
    locationId,
    participants: input.participants,
    source: input.source,
    status:
      online && s.settings.confirmation === "Review online bookings"
        ? "Pending"
        : "Confirmed",
    instructorId: c ? null : (input.instructorId ?? null),
    preferredInstructorId: input.preferredInstructorId ?? null,
    requiredLanguage: input.requiredLanguage ?? null,
    total: c
      ? c.price * input.participants.length
      : price(p!, input.duration, input.participants.length, date, s.settings),
    notes: input.notes ?? "",
    createdAt,
  };
  if (!c) {
    const candidates = privateCandidates(s, r);
    if (r.instructorId) {
      const i = s.instructors.find((i) => i.id === r.instructorId);
      requireRule(i, "Instructor not found.");
      const issue = conflict(s, i, r);
      requireRule(!issue, issue ?? "Instructor unavailable.");
      requireRule(
        candidates.includes(i.id),
        "Assigning this instructor would overbook an existing request.",
      );
    } else
      requireRule(
        candidates.length > 0,
        "This time is sold out. Choose another time or location.",
      );
  }
  return r;
}

// Unassigned requests still claim capacity. Test whether they can fit beside the proposed booking.
export function privateCandidates(s: Snapshot, r: Reservation): string[] {
  const candidates = recommendations(s, r).map((x) => x.instructor.id);
  const affected = s.reservations.filter(
    (x) =>
      x.id !== r.id &&
      !x.courseId &&
      !x.instructorId &&
      active(x) &&
      x.date === r.date,
  );
  if (!affected.length) return candidates;
  const jobs = affected
    .map((booking) => ({
      booking,
      options: recommendations(s, booking).map((x) => x.instructor.id),
    }))
    .filter((x) => x.options.length);
  const priority = (a: (typeof jobs)[number], b: (typeof jobs)[number]) =>
    a.options.length - b.options.length || a.booking.start - b.booking.start;
  let steps = 0;
  function fits(queue: typeof jobs, placed: Map<string, Window[]>): boolean {
    if (!queue.length) return true;
    if (++steps > 4000) return false;
    const [job, ...rest] = queue;
    const window = windowOf(job.booking);
    for (const id of job.options) {
      const periods = placed.get(id) ?? [];
      if (periods.some((period) => overlaps(period, window))) continue;
      placed.set(id, [...periods, window]);
      if (fits(rest, placed)) return true;
      placed.set(id, periods);
    }
    return false;
  }
  // Start with requests connected to this time window, so an unrelated historical conflict cannot block a sale.
  const connected = new Set<string>();
  const windows = [windowOf(r)];
  for (let length = -1; length !== windows.length; ) {
    length = windows.length;
    for (const { booking } of jobs)
      if (
        !connected.has(booking.id) &&
        windows.some((w) => overlaps(w, windowOf(booking)))
      ) {
        connected.add(booking.id);
        windows.push(windowOf(booking));
      }
  }
  const queue = jobs.filter((j) => connected.has(j.booking.id)).sort(priority);
  return candidates.filter((id) => {
    steps = 0;
    return fits(queue, new Map([[id, [windowOf(r)]]]));
  });
}
export function schedulingUpdate(
  s: Snapshot,
  r: Reservation,
  change: Pick<Reservation, "instructorId" | "date" | "start" | "duration">,
) {
  requireRule(!r.courseId, "Edit the course sessions to reschedule a group.");
  requireRule(
    active(r) && r.status !== "Completed",
    "Only active reservations can be rescheduled.",
  );
  const p = s.products.find((p) => p.id === r.productId);
  requireRule(p, "Lesson product not found.");
  privateWindow(s, p, change.date, change.start, change.duration, true);
  const next = { ...r, ...change };
  if (change.instructorId) {
    const i = s.instructors.find((i) => i.id === change.instructorId);
    requireRule(i, "Instructor not found.");
    const issue = conflict(s, i, next);
    requireRule(!issue, issue ?? "Instructor unavailable.");
  }
  const candidates = privateCandidates(s, next);
  requireRule(
    change.instructorId
      ? candidates.includes(change.instructorId)
      : candidates.length > 0,
    "No capacity remains for this time alongside existing reservations.",
  );
  return next;
}
export function availability(
  s: Snapshot,
  {
    productId,
    date,
    duration,
    locationId,
    preferredInstructorId,
    quantity,
  }: {
    productId: string;
    date: string;
    duration: number;
    locationId: string;
    preferredInstructorId?: string;
    quantity: number;
  },
) {
  const p = s.products.find((p) => p.id === productId);
  if (
    !p ||
    !validDate(date) ||
    !p.durations.includes(duration) ||
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    quantity > p.maxParticipants ||
    !s.settings.publicEnabled ||
    date < (s.demo ? s.settings.demoDate : romeDate())
  )
    return [];
  const start = Math.ceil(Math.max(p.earliest, s.settings.open) / 30) * 30;
  const last = Math.min(p.latest, s.settings.close) - duration;
  const times = [];
  for (let time = start; time <= last; time += 30) {
    const r: Reservation = {
      id: "quote",
      voucher: "",
      customerId: "",
      date,
      start: time,
      duration,
      discipline: p.discipline,
      courseId: null,
      productId: p.id,
      locationId,
      participants: [],
      source: "Online storefront",
      status: "Pending",
      instructorId: null,
      preferredInstructorId: preferredInstructorId ?? null,
      requiredLanguage: null,
      total: 0,
      notes: "",
      createdAt: "",
    };
    const options = privateCandidates(s, r);
    if (options.length)
      times.push({
        start: time,
        price: price(p, duration, quantity, date, s.settings),
        preferredAvailable:
          !!preferredInstructorId && options.includes(preferredInstructorId),
      });
  }
  return times;
}
export function voucher(s: Snapshot, r: Reservation): Voucher {
  const l = s.settings.locations.find((l) => l.id === r.locationId);
  const payment = paymentInfo(s, r);
  return {
    id: r.id,
    token: r.voucher,
    reservation: r,
    customer: bookingContact(s, r)?.name ?? "Guest",
    meetingPoint: l?.meetingPoint ?? "Ski school desk",
    location: l?.name ?? s.settings.name,
    paymentStatus: payment.status,
    paid: payment.paid,
    onlineFee: payment.onlineFee,
    grossPaid: payment.grossPaid,
    receiptAvailable: payment.entries.length > 0,
    sessions: s.courses.find((c) => c.id === r.courseId)?.sessions ?? [
      { id: r.id, date: r.date, start: r.start, duration: r.duration },
    ],
  };
}

export function customerVoucher(s: Snapshot, r: Reservation): Voucher {
  return {
    ...voucher(s, r),
    reservation: {
      ...r,
      notes: "",
      absences: undefined,
      participants: r.participants.map(
        ({ name, firstName, lastName, age, sex, level, language }) => ({
          name,
          firstName,
          lastName,
          age,
          sex,
          level,
          language,
        }),
      ),
      customerId: "",
      contact: undefined,
      preferredInstructorId: null,
      requiredLanguage: null,
    },
  };
}
