import {
  active,
  allocation,
  ageGroups,
  clock,
  weekday,
  romeDate,
  inSeason,
  season,
  formatDay,
  paymentInfo,
  bookingContact,
  privateSessions,
  type BookingInput,
  type ChannelRates,
  type Source,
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
import { instructorRanking } from "./ranking";

export class RuleError extends Error {}
const scheduleIndex = Symbol("scheduleIndex");
const turns = new WeakMap<Snapshot, ReturnType<typeof instructorRanking>>();
/** Cached only for read-only snapshots, whose contents cannot change. */
function turnOrder(s: Snapshot) {
  if (!(scheduleIndex in s)) return instructorRanking(s, today(s));
  let ranking = turns.get(s);
  if (!ranking) turns.set(s, (ranking = instructorRanking(s, today(s))));
  return ranking;
}
/** Instructors who change meeting area need this long between two lessons. */
export const DEFAULT_TRAVEL_MINUTES = 30;
export function travelWarnings(
  lessons: {
    id: string;
    start: number;
    duration: number;
    locationId: string;
  }[],
  needed: number,
) {
  const sorted = lessons.toSorted((a, b) => a.start - b.start);
  const warnings = new Map<string, { from: string; to: string; gap: number }>();
  for (let n = 1; n < sorted.length; n++) {
    const previous = sorted[n - 1];
    const next = sorted[n];
    const gap = next.start - previous.start - previous.duration;
    if (previous.locationId !== next.locationId && gap >= 0 && gap < needed)
      warnings.set(next.id, {
        from: previous.locationId,
        to: next.locationId,
        gap,
      });
  }
  return warnings;
}
const today = (s: Snapshot) => (s.demo ? s.settings.demoDate : romeDate());
/** Lessons can only be booked or moved within the configured season. */
export function seasonDate(s: Snapshot, date: string) {
  return inSeason(s.settings, today(s), date);
}
export function seasonMessage(s: Snapshot) {
  const { start, end } = season(s.settings, today(s));
  const label = (day: string) =>
    formatDay(day, { day: "numeric", month: "short", year: "numeric" }, "en");
  return `Lessons run during the season, ${label(start)} – ${label(end)}.`;
}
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
export function channelRate(
  lesson: ChannelRates,
  deskRate: number,
  source: Source,
  date: string,
) {
  const rate =
    source === "Online storefront"
      ? (lesson.onlineRate ?? deskRate)
      : source === "Hotel / agency"
        ? (lesson.partnerRate ?? deskRate)
        : deskRate;
  const promotion = lesson.promotion;
  return source === "Online storefront" &&
    promotion &&
    promotion.start <= date &&
    date <= promotion.end
    ? Math.max(1, Math.round((rate * (100 - promotion.percent)) / 100))
    : rate;
}
export function price(
  product: Product,
  duration: number,
  people: number,
  date: string,
  settings: Pick<Settings, "weekendMarkup">,
  source: Source = "Walk-in",
) {
  return privateSessions({
    id: "quote",
    date,
    start: 0,
    duration,
    packageDays: product.packageDays,
  }).reduce((total, session) => {
    const factor = [0, 6].includes(weekday(session.date))
      ? 100 + settings.weekendMarkup
      : 100;
    return (
      total +
      Math.round(
        ((channelRate(product, product.base, source, session.date) +
          product.additional * (people - 1)) *
          duration *
          factor) /
          6000,
      )
    );
  }, 0);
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
  | "packageDays"
> & { qualification?: string };
type IndexedSnapshot = Snapshot & {
  [scheduleIndex]?: Map<string, Reservation[]>;
};
/**
 * Index private reservations by instructor for a snapshot that will only be
 * read from now on (a client render, a slot search). Mutations must not use it.
 */
export function readOnlySchedule<T extends Snapshot>(s: T): T {
  const indexed = s as T & IndexedSnapshot;
  if (indexed[scheduleIndex]) return s;
  const index = new Map<string, Reservation[]>();
  for (const r of s.reservations)
    if (r.instructorId && !r.courseId) {
      const list = index.get(r.instructorId);
      if (list) list.push(r);
      else index.set(r.instructorId, [r]);
    }
  Object.defineProperty(indexed, scheduleIndex, { value: index });
  return s;
}
export function assignments(
  s: Snapshot,
  instructorId: string,
  date: string,
  ignoreId?: string,
) {
  const index = (s as IndexedSnapshot)[scheduleIndex];
  const pool = index ? (index.get(instructorId) ?? []) : s.reservations;
  return [
    ...pool
      .filter(
        (r) =>
          r.instructorId === instructorId &&
          !r.courseId &&
          r.date <= date &&
          active(r) &&
          r.id !== ignoreId,
      )
      .flatMap((r) =>
        privateSessions(r)
          .filter((slot) => slot.date === date)
          .map((slot) => ({ ...slot, id: r.id, locationId: r.locationId })),
      ),
    ...s.courses
      .filter(
        (c) =>
          c.instructorId === instructorId && c.published && c.id !== ignoreId,
      )
      .flatMap((c) =>
        c.sessions
          .filter((slot) => slot.date === date)
          .map((slot) => ({ ...slot, id: c.id, locationId: c.locationId })),
      ),
  ];
}
export type Obstacle = {
  kind:
    | "inactive"
    | "discipline"
    | "location"
    | "language"
    | "qualification"
    | "lessonType"
    | "hours"
    | "absent"
    | "busy";
  message: string;
};
/** Why this instructor could not teach the lesson even with an empty diary. */
export function unfit(s: Snapshot, i: Instructor, l: Lesson): Obstacle | null {
  if ((l.packageDays ?? 1) > 1) {
    for (const slot of privateSessions(l)) {
      const issue = unfit(s, i, { ...l, date: slot.date, packageDays: 1 });
      if (issue) return issue;
    }
    return null;
  }
  const no = (kind: Obstacle["kind"], message: string) => ({ kind, message });
  const w = windowOf(l);
  if (!i.active) return no("inactive", "This instructor is deactivated.");
  if (!i.disciplines.includes(l.discipline))
    return no(
      "discipline",
      `${i.name} does not teach ${l.discipline.toLowerCase()}.`,
    );
  if (!i.locations.includes(l.locationId))
    return no("location", `${i.name} does not work at this location.`);
  if (l.requiredLanguage && !i.languages.includes(l.requiredLanguage))
    return no("language", `${i.name} does not speak the required language.`);
  const q =
    l.qualification ??
    s.products.find((p) => p.id === l.productId)?.qualification;
  if (q && !i.qualifications.includes(q))
    return no("qualification", `${i.name} is missing the ${q} qualification.`);
  const type = l.productId ? "Private" : "Group";
  if (i.lessonTypes?.length && !i.lessonTypes.includes(type))
    return no(
      "lessonType",
      `${i.name} does not teach ${type.toLowerCase()} lessons.`,
    );
  const shift = i.shifts.find((sh) => sh.weekday === weekday(l.date));
  if (!shift || w.start < shift.start || w.end > shift.end)
    return no(
      "hours",
      `${i.name} is outside working hours at ${clock(w.start)}–${clock(w.end)}.`,
    );
  if (shift.breaks.some((b) => overlaps(b, w)))
    return no("hours", `${i.name} has a scheduled break during this lesson.`);
  const absence = i.blocks.find((b) => b.date === l.date && overlaps(b, w));
  if (absence)
    return no("absent", `${i.name} is unavailable (${absence.reason}).`);
  return null;
}
export function conflict(s: Snapshot, i: Instructor, l: Lesson): string | null {
  for (const slot of privateSessions(l)) {
    const lesson = { ...l, date: slot.date, packageDays: 1 };
    const issue = unfit(s, i, lesson);
    if (issue) return issue.message;
    const booked = assignments(s, i.id, slot.date, l.id).find((a) =>
      overlaps(windowOf(a), windowOf(l)),
    );
    if (booked)
      return `${i.name} already has a lesson at ${clock(booked.start)}–${clock(booked.start + booked.duration)}.`;
  }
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
/** Points for being first in the turn order, and against a rushed transfer. */
const TURN_WEIGHT = 10;
export const TRAVEL_PENALTY = 45;
export function recommendations(
  s: Snapshot,
  r: Lesson &
    Pick<Reservation, "courseId" | "customerId" | "preferredInstructorId">,
) {
  const course = s.courses.find((c) => c.id === r.courseId);
  const people = r.participants;
  const taughtBefore = new Set(
    r.customerId
      ? s.reservations
          .filter(
            (previous) =>
              previous.id !== r.id &&
              previous.customerId === r.customerId &&
              previous.date <= r.date &&
              active(previous),
          )
          .map((previous) => allocation(s, previous))
      : [],
  );
  const turn = turnOrder(s);
  const travel = s.settings.travelMinutes ?? DEFAULT_TRAVEL_MINUTES;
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
      const position = turn.get(i.id)?.position ?? turn.size;
      let fit = TURN_WEIGHT * (1 - position / (turn.size + 1));
      const reasons: string[] = [];
      const lessonId = r.courseId ?? r.productId;
      if (lessonId && i.preferredLessonIds?.includes(lessonId)) {
        fit += 36;
        reasons.push("Preferred for this lesson");
      }
      if (i.id === r.preferredInstructorId) {
        fit += 45;
        reasons.push("Requested instructor");
      }
      if (
        people.length &&
        people.every((p) => i.languages.includes(p.language))
      ) {
        fit += 40;
        reasons.push("Speaks every participant’s preferred language");
      }
      if (
        people.length &&
        people.every((p) =>
          i.ageGroups.includes(ageGroups[p.age < 13 ? 0 : p.age < 18 ? 1 : 2]),
        )
      ) {
        fit += 14;
        reasons.push("Works with this age group");
      }
      if (people.length && people.every((p) => i.levels.includes(p.level))) {
        fit += 12;
        reasons.push("Teaches this skill level");
      }
      if (taughtBefore.has(i.id)) {
        fit += 18;
        reasons.push("Has taught this customer before");
      }
      const lessons = assignments(s, i.id, r.date, r.id);
      const load = lessons.reduce((sum, slot) => sum + slot.duration, 0);
      const strengths = [...reasons];
      let score = fit + Math.max(0, 12 - load / 30);
      if (
        travelWarnings([...lessons, { ...r, locationId: r.locationId }], travel)
          .size
      ) {
        score -= TRAVEL_PENALTY;
        reasons.push("Little time to change area");
      }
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
      return [
        {
          instructor: i,
          score: Math.max(0, Math.round(score)),
          reasons,
          load,
          /** What suits this lesson whatever else is on that day. */
          fit,
          strengths,
        },
      ];
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        (turn.get(a.instructor.id)?.position ?? 0) -
          (turn.get(b.instructor.id)?.position ?? 0) ||
        a.instructor.name.localeCompare(b.instructor.name) ||
        a.instructor.id.localeCompare(b.instructor.id),
    );
}
export function privateWindow(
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
  const partner =
    input.partnerId &&
    s.office.partners?.find(
      (item) => item.active && item.id === input.partnerId,
    );
  requireRule(
    !input.partnerId ||
      (partner && (online || input.source === "Hotel / agency")),
    "This booking partner is unavailable.",
  );
  const rateSource = partner ? "Hotel / agency" : input.source;
  requireRule(!online || s.settings.publicEnabled, "Online booking is closed.");
  const date = c?.sessions[0].date ?? input.date;
  requireRule(seasonDate(s, date), seasonMessage(s));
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
    packageDays: p?.packageDays,
    locationId,
    participants: input.participants,
    source: input.source,
    salesPartner: partner
      ? { id: partner.id, commissionPercent: partner.commissionPercent }
      : undefined,
    status:
      online && s.settings.confirmation === "Review online bookings"
        ? "Pending"
        : "Confirmed",
    instructorId: c ? null : (input.instructorId ?? null),
    preferredInstructorId: input.preferredInstructorId ?? null,
    requiredLanguage: input.requiredLanguage ?? null,
    total: c
      ? channelRate(c, c.price, rateSource, date) * input.participants.length
      : price(
          p!,
          input.duration,
          input.participants.length,
          date,
          s.settings,
          rateSource,
        ),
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
    } else {
      requireRule(
        candidates.length > 0,
        "This time is sold out. Choose another time or location.",
      );
      if (s.settings.autoAssign) r.instructorId = candidates[0];
    }
  }
  return r;
}

// Unassigned requests still claim capacity. Test whether they can fit beside the proposed booking.
export function privateCandidates(s: Snapshot, r: Reservation): string[] {
  return preservePrivateCapacity(
    s,
    privateSessions(r),
    recommendations(s, r).map((x) => x.instructor.id),
    r.id,
  );
}

export function preservePrivateCapacity(
  s: Snapshot,
  slots: Session[],
  candidates: string[],
  ignoreId?: string,
) {
  if (!candidates.length) return [];
  const overlapsSession = (a: Session, b: Session) =>
    a.date === b.date && overlaps(windowOf(a), windowOf(b));
  const windows = [...slots];
  const affected = s.reservations.filter(
    (x) => x.id !== ignoreId && !x.courseId && !x.instructorId && active(x),
  );
  const connected = new Map<
    string,
    { booking: Reservation; sessions: Session[] }
  >();
  const possible = affected.map((booking) => ({
    booking,
    sessions: privateSessions(booking),
  }));
  for (let length = -1; length !== windows.length;) {
    length = windows.length;
    for (const job of possible) {
      if (
        connected.has(job.booking.id) ||
        !job.sessions.some((slot) =>
          windows.some((other) => overlapsSession(other, slot)),
        )
      )
        continue;
      connected.set(job.booking.id, job);
      windows.push(...job.sessions);
    }
  }
  const queue = [...connected.values()]
    .map((job) => ({
      ...job,
      options: recommendations(s, job.booking).map(
        (item) => item.instructor.id,
      ),
    }))
    .filter((job) => job.options.length)
    .sort(
      (a, b) =>
        a.options.length - b.options.length ||
        a.booking.start - b.booking.start,
    );
  let steps = 0;
  function fits(index: number, placed: Map<string, Session[]>): boolean {
    if (index === queue.length) return true;
    if (++steps > 4000) return false;
    const job = queue[index];
    for (const id of job.options) {
      const periods = placed.get(id) ?? [];
      if (
        periods.some((period) =>
          job.sessions.some((slot) => overlapsSession(period, slot)),
        )
      )
        continue;
      placed.set(id, [...periods, ...job.sessions]);
      if (fits(index + 1, placed)) return true;
      placed.set(id, periods);
    }
    return false;
  }
  return candidates.filter((id) => {
    steps = 0;
    return fits(0, new Map([[id, slots]]));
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
  requireRule(
    change.date === r.date || seasonDate(s, change.date),
    seasonMessage(s),
  );
  const next = { ...r, ...change };
  if (change.instructorId) {
    const i = s.instructors.find((i) => i.id === change.instructorId);
    requireRule(i, "Instructor not found.");
    const issue = conflict(s, i, next);
    requireRule(!issue, issue ?? "Instructor unavailable.");
  }
  const candidates = privateCandidates(s, next);
  // More requests than instructors already: staff may still place this one.
  const overbooked =
    !candidates.length &&
    !!change.instructorId &&
    change.instructorId !== r.instructorId &&
    change.date === r.date &&
    change.start === r.start &&
    change.duration === r.duration;
  requireRule(
    overbooked ||
      (change.instructorId
        ? candidates.includes(change.instructorId)
        : candidates.length > 0),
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
    rateSource = "Online storefront",
  }: {
    productId: string;
    date: string;
    duration: number;
    locationId: string;
    preferredInstructorId?: string;
    quantity: number;
    rateSource?: Source;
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
    date < (s.demo ? s.settings.demoDate : romeDate()) ||
    !seasonDate(s, date)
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
      packageDays: p.packageDays,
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
        price: price(p, duration, quantity, date, s.settings, rateSource),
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
    grossPaid: payment.grossPaid + payment.prepaid,
    receiptAvailable: payment.entries.length > 0,
    sessions:
      s.courses.find((c) => c.id === r.courseId)?.sessions ??
      privateSessions(r),
  };
}

export function customerVoucher(s: Snapshot, r: Reservation): Voucher {
  return {
    ...voucher(s, r),
    reservation: {
      ...r,
      notes: "",
      absences: undefined,
      checkIns: undefined,
      smsOptIn: undefined,
      salesPartner: undefined,
      prepaid: undefined,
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
