/**
 * Plans the whole unassigned queue together instead of one lesson at a time:
 * place as many lessons as possible, then find the best overall match of
 * guests and instructors. Nothing is saved here. Staff review the plan, and
 * the "assign" mutation checks it again before applying it.
 */
import {
  active,
  privateSessions,
  shiftDate,
  type Course,
  type Instructor,
  type Reservation,
  type Session,
  type Snapshot,
} from "./model";
import { isAwaitingCheckout } from "./office-model";
import {
  assignments,
  conflict,
  courseLesson,
  DEFAULT_TRAVEL_MINUTES,
  overlaps,
  readOnlySchedule,
  recommendations,
  seasonDate,
  TRAVEL_PENALTY,
  travelWarnings,
  unfit,
  windowOf,
  type Obstacle,
} from "./rules";

/** Staff decisions the plan must respect: an instructor, or another time. */
export type PlanChoice = {
  instructorId?: string;
  date?: string;
  start?: number;
};
export type PlanNote = {
  text: string;
  values?: Record<string, string | number>;
};
export type PlannedLesson = {
  id: string;
  kind: "private" | "course";
  date: string;
  start: number;
  duration: number;
  /** The instructor who can no longer teach it, or null if it had none. */
  from: string | null;
  instructorId: string;
  reasons: string[];
  warnings: PlanNote[];
  /** Instructors staff may pick instead, best first. */
  options: string[];
  /** A lesson handed to a colleague to free this instructor. */
  move?: { id: string; from: string; to: string; date: string; start: number };
};
export type UnplacedLesson = Pick<
  PlannedLesson,
  "id" | "kind" | "date" | "start" | "duration" | "from"
> & {
  /** How many instructors are ruled out, by first reason. */
  obstacles: Partial<Record<Obstacle["kind"], number>>;
  times: { date: string; start: number }[];
};
export type AssignmentPlan = {
  lessons: PlannedLesson[];
  unplaced: UnplacedLesson[];
};

type Subject = Parameters<typeof recommendations>[1];
type Job = {
  id: string;
  kind: "private" | "course";
  subject: Subject;
  course?: Course;
  sessions: Session[];
  from: string | null;
  fits: Map<string, { fit: number; strengths: string[] }>;
  weight: number;
};

const PLACED = 1000;
const EARLY_BOOKING = 200;
const CHOSEN = 5000;
const SAME_INSTRUCTOR = 18;
const BACK_TO_BACK = 8;
/** Points lost per squared teaching hour, so long days fill up last. */
const LONG_DAY = 0.7;
const SEARCH_LIMIT = 3000;

const clash = (a: Session[], b: Session[]) =>
  a.some((x) =>
    b.some((y) => x.date === y.date && overlaps(windowOf(x), windowOf(y))),
  );

function untouched(s: Snapshot, r: Reservation) {
  const sessions = new Set(privateSessions(r).map((slot) => slot.id));
  return (
    active(r) &&
    r.status !== "Completed" &&
    !r.checkIns?.length &&
    !isAwaitingCheckout(s, r.id) &&
    !s.office.deliveries?.some((item) => sessions.has(item.sessionId))
  );
}

/**
 * Upcoming lessons that need an instructor: private lessons without one or
 * whose instructor can no longer teach them, and courses without one.
 */
export function assignmentQueue(s: Snapshot, today: string) {
  const people = new Map(s.instructors.map((i) => [i.id, i]));
  return {
    reservations: s.reservations.filter((r) => {
      if (
        r.courseId ||
        !active(r) ||
        r.status === "Completed" ||
        privateSessions(r).at(-1)!.date < today ||
        isAwaitingCheckout(s, r.id)
      )
        return false;
      if (!r.instructorId) return true;
      const i = people.get(r.instructorId);
      return r.date >= today && untouched(s, r) && (!i || !!conflict(s, i, r));
    }),
    courses: s.courses.filter(
      (c) =>
        c.published &&
        !c.instructorId &&
        c.sessions.length > 0 &&
        c.sessions.every((slot) => slot.date >= today) &&
        !s.reservations.some(
          (r) => r.courseId === c.id && isAwaitingCheckout(s, r.id),
        ),
    ),
  };
}

export function planAssignments(
  school: Snapshot,
  {
    today,
    now = 0,
    ids,
    choices = {},
  }: {
    today: string;
    /** Minutes since midnight; lessons that have started are never moved. */
    now?: number;
    /** Report only these lessons. The rest of the queue keeps its place. */
    ids?: string[];
    choices?: Record<string, PlanChoice>;
  },
): AssignmentPlan {
  const queue = assignmentQueue(school, today);
  const queued = new Map(queue.reservations.map((r) => [r.id, r]));
  // The same school with the queue's lessons taken off every diary.
  const s: Snapshot = readOnlySchedule({
    ...school,
    reservations: school.reservations.map((r) => {
      if (!queued.has(r.id)) return r;
      const { date = r.date, start = r.start } = choices[r.id] ?? {};
      return { ...r, date, start, instructorId: null };
    }),
  });
  const instructors = new Map<string, Instructor>(
    s.instructors.map((i) => [i.id, i]),
  );
  const travel = s.settings.travelMinutes ?? DEFAULT_TRAVEL_MINUTES;

  // Guests still at the checkout hold their place, but are never reported.
  const waiting = s.reservations.filter(
    (r) =>
      queued.has(r.id) ||
      (!r.courseId &&
        !r.instructorId &&
        active(r) &&
        r.date >= today &&
        isAwaitingCheckout(s, r.id)),
  );
  const jobs: Job[] = [
    ...waiting
      .toSorted(
        (a, b) =>
          a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
      )
      .map((r, n) => ({
        id: r.id,
        kind: "private" as const,
        subject: r,
        sessions: privateSessions(r),
        from: queued.get(r.id)?.instructorId ?? null,
        weight: PLACED + EARLY_BOOKING * (1 - n / waiting.length),
      })),
    ...queue.courses.map((course) => ({
      id: course.id,
      kind: "course" as const,
      course,
      subject: {
        ...courseLesson(course, course.sessions[0]),
        courseId: course.id,
        customerId: "",
        preferredInstructorId: null,
        participants: s.reservations
          .filter((r) => r.courseId === course.id && active(r))
          .flatMap((r) => r.participants),
      },
      sessions: course.sessions,
      from: null,
      // A course is several families at once.
      weight: 2 * PLACED,
    })),
  ].map((job) => ({ ...job, fits: new Map() }));
  const options = new Map<string, string[]>();
  for (const job of jobs) {
    const matches = recommendations(s, job.subject);
    options.set(
      job.id,
      matches.map(({ instructor }) => instructor.id),
    );
    const chosen = choices[job.id]?.instructorId;
    for (const { instructor, fit, strengths } of matches)
      if (!chosen || chosen === instructor.id)
        job.fits.set(instructor.id, { fit, strengths });
    if (chosen) job.weight += CHOSEN;
  }

  type Slot = Session & { locationId: string };
  const diaries = new Map<string, Slot[]>();
  /** Lessons already handed over; their old time stays reserved. */
  const handedOver = new Set<string>();
  function diary(id: string, date: string) {
    const key = id + "|" + date;
    let list = diaries.get(key);
    if (!list) diaries.set(key, (list = assignments(s, id, date)));
    return list;
  }
  const slotsOf = (job: Job, date: string): Slot[] =>
    job.sessions
      .filter((slot) => slot.date === date)
      .map((slot) => ({ ...slot, locationId: job.subject.locationId }));

  function dayValue(slots: Slot[]) {
    const sorted = slots.toSorted((a, b) => a.start - b.start);
    const hours = sorted.reduce((sum, slot) => sum + slot.duration, 0) / 60;
    const joined = sorted.filter(
      (slot, n) =>
        n > 0 &&
        sorted[n - 1].start + sorted[n - 1].duration === slot.start &&
        sorted[n - 1].locationId === slot.locationId,
    ).length;
    return (
      joined * BACK_TO_BACK -
      hours * hours * LONG_DAY -
      travelWarnings(sorted, travel).size * TRAVEL_PENALTY
    );
  }
  const known = new Map<string, number>();
  /** What these queued lessons are worth when one instructor takes them all. */
  function worth(id: string, held: Job[]) {
    if (!held.length) return 0;
    const key =
      id +
      "|" +
      held
        .map((job) => job.id)
        .sort()
        .join();
    const before = known.get(key);
    if (before !== undefined) return before;
    let total = 0;
    const guests = new Set<string>();
    for (const job of held) {
      total += job.weight + (job.fits.get(id)?.fit ?? 0);
      if (job.subject.customerId) {
        if (guests.has(job.subject.customerId)) total += SAME_INSTRUCTOR;
        guests.add(job.subject.customerId);
      }
    }
    const dates = new Set(
      held.flatMap((job) => job.sessions.map((slot) => slot.date)),
    );
    for (const date of dates) {
      const fixed = diary(id, date).filter((slot) => !handedOver.has(slot.id));
      total +=
        dayValue([...fixed, ...held.flatMap((job) => slotsOf(job, date))]) -
        dayValue(fixed);
    }
    known.set(key, total);
    return total;
  }

  const placed = new Map<string, string>();
  const held = new Map<string, Job[]>(s.instructors.map((i) => [i.id, []]));
  const take = (id: string) => held.get(id)!;
  function put(job: Job, id: string) {
    placed.set(job.id, id);
    held.set(id, [...take(id), job]);
  }
  function drop(job: Job) {
    const id = placed.get(job.id);
    if (!id) return;
    placed.delete(job.id);
    held.set(
      id,
      take(id).filter((other) => other !== job),
    );
  }
  const gain = (job: Job, id: string) =>
    worth(id, [...take(id), job]) - worth(id, take(id));
  const blocking = (job: Job, id: string) =>
    take(id).filter((other) => clash(other.sessions, job.sessions));
  function best(job: Job) {
    let found: { id: string; gain: number } | null = null;
    let second = -Infinity;
    for (const id of job.fits.keys()) {
      if (blocking(job, id).length) continue;
      const value = gain(job, id);
      if (!found || value > found.gain) {
        second = found?.gain ?? -Infinity;
        found = { id, gain: value };
      } else if (value > second) second = value;
    }
    return found && { ...found, regret: found.gain - second };
  }

  // 1. Place first whoever would lose most by waiting.
  const open = new Map(jobs.map((job) => [job, best(job)]));
  while (open.size) {
    let next: Job | null = null;
    let choice: ReturnType<typeof best> = null;
    for (const [job, option] of open) {
      if (!option) open.delete(job);
      else if (
        !choice ||
        option.regret > choice.regret ||
        (option.regret === choice.regret && option.gain > choice.gain)
      ) {
        next = job;
        choice = option;
      }
    }
    if (!next || !choice) break;
    put(next, choice.id);
    open.delete(next);
    for (const job of open.keys())
      if (job.fits.has(choice.id)) open.set(job, best(job));
  }

  // 2. Make room by passing queued lessons along a chain of instructors.
  let steps = 0;
  function squeeze(job: Job, depth: number, seen: Set<Job>): boolean {
    const free = best(job);
    if (free) {
      put(job, free.id);
      return true;
    }
    if (!depth) return false;
    const routes = [...job.fits.keys()]
      .map((id) => ({ id, others: blocking(job, id) }))
      .filter(({ others }) => !others.some((other) => seen.has(other)))
      .sort((a, b) => a.others.length - b.others.length);
    for (const { id, others } of routes) {
      if (++steps > SEARCH_LIMIT) return false;
      const saved = { placed: new Map(placed), held: new Map(held) };
      others.forEach(drop);
      put(job, id);
      const chain = new Set([...seen, job]);
      if (others.every((other) => squeeze(other, depth - 1, chain)))
        return true;
      placed.clear();
      for (const [key, value] of saved.placed) placed.set(key, value);
      for (const [key, value] of saved.held) held.set(key, value);
    }
    return false;
  }
  function fillGaps() {
    let changed = false;
    for (const job of jobs)
      if (!placed.has(job.id) && job.fits.size) {
        steps = 0;
        changed = squeeze(job, 4, new Set()) || changed;
      }
    return changed;
  }

  // 3. Swap until no single change or exchange makes the plan better.
  function improve() {
    let changed = false;
    for (const job of jobs) {
      const current = placed.get(job.id);
      const stay = current
        ? worth(current, take(current)) -
          worth(
            current,
            take(current).filter((other) => other !== job),
          )
        : 0;
      drop(job);
      let top: { id: string; other?: Job; to?: string; value: number } | null =
        null;
      for (const id of job.fits.keys()) {
        const others = blocking(job, id);
        if (others.length > 1) continue;
        const [other] = others;
        if (!other) {
          const value = gain(job, id);
          if (!top || value > top.value) top = { id, value };
          continue;
        }
        const before = worth(id, take(id));
        drop(other);
        put(job, id);
        const change = worth(id, take(id)) - before;
        const home = best(other);
        const value = change + (home?.gain ?? 0);
        if (!top || value > top.value) top = { id, other, to: home?.id, value };
        drop(job);
        put(other, id);
      }
      if (top && top.value > stay + 1e-6) {
        if (top.other) drop(top.other);
        put(job, top.id);
        if (top.other && top.to) put(top.other, top.to);
        changed = true;
      } else if (current) put(job, current);
    }
    return changed;
  }
  fillGaps();
  for (let round = 0; round < 12; round++) if (!improve() && !fillGaps()) break;

  // 4. Still stuck: hand one lesson on the calendar to an equal colleague.
  const moves = new Map<string, NonNullable<PlannedLesson["move"]>>();
  const reported = ids && new Set(ids);
  const visible = (job: Job) =>
    (job.kind === "course" || queued.has(job.id)) &&
    (!reported || reported.has(job.id));
  const fitsAnyway = (job: Job, i: Instructor) =>
    job.course
      ? job.sessions.every(
          (slot) => !unfit(s, i, courseLesson(job.course!, slot)),
        )
      : !unfit(s, i, job.subject);
  const bookings = new Map(s.reservations.map((r) => [r.id, r]));
  for (const job of jobs) {
    if (
      placed.has(job.id) ||
      !visible(job) ||
      choices[job.id]?.instructorId ||
      job.sessions.some((slot) => slot.date === today && slot.start < now)
    )
      continue;
    let top: { id: string; to: string; other: Job; value: number } | null =
      null;
    for (const i of s.instructors) {
      if (blocking(job, i.id).length || !fitsAnyway(job, i)) continue;
      const inTheWay = new Set(
        job.sessions.flatMap((slot) =>
          diary(i.id, slot.date)
            .filter((other) => overlaps(windowOf(slot), windowOf(other)))
            .map((other) => other.id),
        ),
      );
      if (inTheWay.size !== 1) continue;
      const r = bookings.get([...inTheWay][0]);
      // Guests keep an instructor they asked for or already know.
      if (
        !r ||
        handedOver.has(r.id) ||
        r.requested ||
        r.preferredInstructorId === i.id ||
        (r.packageDays ?? 1) > 1 ||
        r.date < today ||
        (r.date === today && r.start <= now) ||
        !untouched(s, r)
      )
        continue;
      const other: Job = {
        id: r.id,
        kind: "private",
        subject: r,
        sessions: privateSessions(r),
        from: i.id,
        fits: new Map(),
        weight: 0,
      };
      const speaks = (id: string) =>
        r.participants.every((p) =>
          instructors.get(id)!.languages.includes(p.language),
        );
      for (const match of recommendations(s, r)) {
        const to = match.instructor.id;
        if (
          to === i.id ||
          blocking(other, to).length ||
          (speaks(i.id) && !speaks(to))
        )
          continue;
        other.fits.set(to, match);
        const value = gain(other, to);
        if (!top || value > top.value) top = { id: i.id, to, other, value };
      }
    }
    if (!top) continue;
    const { id, to, other } = top;
    handedOver.add(other.id);
    known.clear();
    const [slot] = other.sessions;
    moves.set(job.id, {
      id: other.id,
      from: id,
      to,
      date: slot.date,
      start: slot.start,
    });
    put(job, id);
    put(other, to);
  }

  const lessons: PlannedLesson[] = [];
  const unplaced: UnplacedLesson[] = [];
  for (const job of jobs) {
    if (!visible(job)) continue;
    const [{ date, start, duration }] = job.sessions;
    const common = { id: job.id, kind: job.kind, date, start, duration };
    const id = placed.get(job.id);
    if (id)
      lessons.push({
        ...common,
        from: job.from,
        instructorId: id,
        ...explain(job, id),
        options: options.get(job.id) ?? [],
        move: moves.get(job.id),
      });
    else {
      const obstacles: UnplacedLesson["obstacles"] = {};
      for (const i of s.instructors) {
        if (!i.active) continue;
        const issue = job.course
          ? job.sessions
              .map((slot) => unfit(s, i, courseLesson(job.course!, slot)))
              .find(Boolean)
          : unfit(s, i, job.subject);
        const kind = issue?.kind ?? "busy";
        obstacles[kind] = (obstacles[kind] ?? 0) + 1;
      }
      unplaced.push({
        ...common,
        from: job.from,
        obstacles,
        times: job.kind === "private" ? otherTimes(job) : [],
      });
    }
  }
  const byTime = (a: UnplacedLesson | PlannedLesson, b: typeof a) =>
    a.date.localeCompare(b.date) ||
    a.start - b.start ||
    a.id.localeCompare(b.id);
  return { lessons: lessons.sort(byTime), unplaced: unplaced.sort(byTime) };

  function explain(job: Job, id: string) {
    const i = instructors.get(id)!;
    const people = job.subject.participants;
    const reasons = [
      ...(job.fits.get(id)?.strengths ??
        (people.length && people.every((p) => i.languages.includes(p.language))
          ? ["Speaks every participant’s preferred language"]
          : [])),
    ];
    const warnings: PlanNote[] = [];
    const others = take(id).filter((other) => other !== job);
    if (
      job.subject.customerId &&
      others.some(
        (other) => other.subject.customerId === job.subject.customerId,
      )
    )
      reasons.push("Same instructor for this guest’s lessons");
    const areas = new Map(s.settings.locations.map((l) => [l.id, l.name]));
    let joined = false;
    for (const date of new Set(job.sessions.map((slot) => slot.date))) {
      const own = slotsOf(job, date);
      const rest = [
        ...diary(id, date).filter((slot) => !handedOver.has(slot.id)),
        ...others.flatMap((other) => slotsOf(other, date)),
      ];
      joined ||= own.some((slot) =>
        rest.some(
          (other) =>
            other.locationId === slot.locationId &&
            (other.start + other.duration === slot.start ||
              slot.start + slot.duration === other.start),
        ),
      );
      const before = travelWarnings(rest, travel);
      for (const [slot, issue] of travelWarnings([...own, ...rest], travel))
        if (!before.has(slot))
          warnings.push({
            text: "Only {minutes} min to get from {from} to {to}",
            values: {
              minutes: issue.gap,
              from: areas.get(issue.from) ?? "",
              to: areas.get(issue.to) ?? "",
            },
          });
    }
    if (joined) reasons.push("Fits next to an existing lesson");
    const wanted = job.subject.preferredInstructorId;
    if (wanted && wanted !== id)
      warnings.push({
        text: "{name} was requested but is not free",
        values: { name: instructors.get(wanted)?.name ?? "" },
      });
    if (people.some((p) => !i.languages.includes(p.language)))
      warnings.push({ text: "Does not speak every participant’s language" });
    return { reasons, warnings };
  }

  /** The nearest times this lesson would fit once the plan is applied. */
  function otherTimes(job: Job) {
    const r = bookings.get(job.id)!;
    const product = s.products.find((p) => p.id === r.productId);
    if (!product) return [];
    const opens = Math.max(product.earliest, s.settings.open);
    const closes = Math.min(product.latest, s.settings.close);
    const works = (date: string, start: number) => {
      if (
        start % 15 ||
        start < opens ||
        start + r.duration > closes ||
        (date === today && start < now) ||
        !seasonDate(s, date)
      )
        return false;
      const subject = { ...r, date, start };
      const sessions = privateSessions(subject);
      return s.instructors.some(
        (i) =>
          !conflict(s, i, subject) &&
          !take(i.id).some((other) => clash(other.sessions, sessions)),
      );
    };
    const times: { date: string; start: number }[] = [];
    const first = Math.ceil(opens / 30) * 30;
    const starts = Array.from(
      { length: Math.max(0, Math.floor((closes - first) / 30) + 1) },
      (_, n) => first + n * 30,
    ).sort((a, b) => Math.abs(a - r.start) - Math.abs(b - r.start) || a - b);
    for (let n = 0; n <= 3 && times.length < 3; n++) {
      const date = shiftDate(r.date, n);
      for (const start of starts)
        if (
          times.length < 3 &&
          (n > 0 || start !== r.start) &&
          works(date, start)
        )
          times.push({ date, start });
    }
    return times;
  }
}
