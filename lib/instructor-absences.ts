import {
  active,
  bookingContact,
  paymentDay,
  privateSessions,
  weekday,
  type Course,
  type Instructor,
  type Reservation,
  type Session,
  type Snapshot,
  type Window,
  isPaidBlock,
} from "./model";
import {
  isAwaitingCheckout,
  lessonUTC,
  type InstructorAbsenceReport,
} from "./office-model";
import {
  courseLesson,
  overlaps,
  preservePrivateCapacity,
  recommendations,
  requireRule,
  windowOf,
} from "./rules";

export type ReportInput = { id: string; date: string; hours?: Window };

export function instructorDayStatus(instructor: Instructor, date: string) {
  if (!instructor.active) return { status: "inactive" } as const;
  const shift = instructor.shifts.find(
    (item) => item.weekday === weekday(date),
  );
  if (!shift) return { status: "off-duty" } as const;
  // Paid duties keep an instructor away from lessons but are not absences.
  const blocks = instructor.blocks.filter(
    (item) => item.date === date && overlaps(item, shift) && !isPaidBlock(item),
  );
  const boundaries = [
    shift.start,
    shift.end,
    ...[...shift.breaks, ...blocks].flatMap(({ start, end }) => [start, end]),
  ]
    .filter((minute) => minute >= shift.start && minute <= shift.end)
    .sort((a, b) => a - b);
  const absent: Window[] = [];
  let hasWorkingTime = false;
  for (let index = 1; index < boundaries.length; index++) {
    const period = { start: boundaries[index - 1], end: boundaries[index] };
    if (
      period.start === period.end ||
      shift.breaks.some((item) => overlaps(item, period))
    )
      continue;
    if (blocks.some((item) => overlaps(item, period))) {
      const last = absent.at(-1);
      if (last?.end === period.start) last.end = period.end;
      else absent.push(period);
    } else {
      hasWorkingTime = true;
    }
  }
  if (absent.length)
    return { status: hasWorkingTime ? "partial" : "absent", absent } as const;
  if (hasWorkingTime) return { status: "scheduled", shift } as const;
  return { status: "off-duty" } as const;
}

export function reportInstructorAbsence(
  school: Snapshot,
  instructorId: string,
  { id, date, hours }: ReportInput,
) {
  const instructor = school.instructors.find(
    (item) => item.id === instructorId && item.active,
  );
  requireRule(instructor, "Your instructor account is inactive.");
  const reports = (school.office.instructorAbsenceReports ??= []);
  const previous = reports.find(
    (item) => item.id === id && item.instructorId === instructorId,
  );
  if (previous) return previous;
  requireRule(
    !reports.some((item) => item.id === id),
    "Send a new absence report.",
  );
  requireRule(date >= paymentDay(school), "Choose today or a future date.");
  const shift = instructor.shifts.find(
    (item) => item.weekday === weekday(date),
  );
  requireRule(shift, "You have no scheduled shift on this date.");
  const { start, end } = hours ?? shift;
  requireRule(
    start >= shift.start && end <= shift.end && start < end,
    "Choose a time within your scheduled shift.",
  );
  requireRule(
    school.demo || lessonUTC(date, end) > Date.now(),
    "Choose a period that has not already ended.",
  );
  requireRule(
    !instructor.blocks.some(
      (item) => item.date === date && item.start <= start && item.end >= end,
    ),
    "An absence already covers those hours.",
  );

  const report = {
    id,
    instructorId,
    date,
    start,
    end,
    createdAt: new Date().toISOString(),
  };
  instructor.blocks.push({
    kind: "Absent",
    id,
    date,
    start,
    end,
    reason: "Instructor reported unavailable",
  });
  reports.unshift(report);
  school.activity.unshift({
    id,
    title: "Instructor reported unavailable",
    detail: instructor.name + " · " + date,
    at: report.createdAt,
  });
  return report;
}

type AffectedLesson =
  | {
      kind: "private";
      id: string;
      title: string;
      slots: Session[];
      booking: Reservation;
      locked: boolean;
    }
  | {
      kind: "course";
      id: string;
      title: string;
      slots: Session[];
      course: Course;
      roster: Reservation[];
      locked: boolean;
    };

export function affectedLessons(
  school: Snapshot,
  report: InstructorAbsenceReport,
): AffectedLesson[] {
  const instructor = school.instructors.find(
    (item) => item.id === report.instructorId,
  );
  if (!instructor?.blocks.some((item) => item.id === report.id)) return [];

  const delivered = (slot: Session) =>
    school.office.deliveries?.some(
      (item) =>
        item.sessionId === slot.id &&
        item.date === slot.date &&
        item.start === slot.start,
    );
  const overlapsReport = (slot: Session) =>
    slot.date === report.date &&
    overlaps(windowOf(slot), report) &&
    !delivered(slot) &&
    (school.demo
      ? slot.date >= paymentDay(school)
      : lessonUTC(slot.date, slot.start + slot.duration) > Date.now());
  const results: AffectedLesson[] = [];
  const bookings = school.reservations.filter(
    (r) => active(r) && r.status !== "Completed",
  );
  for (const booking of bookings) {
    if (
      booking.courseId ||
      booking.instructorId !== instructor.id ||
      isAwaitingCheckout(school, booking.id)
    )
      continue;
    const sessions = privateSessions(booking);
    const slots = sessions.filter(overlapsReport);
    if (!slots.length) continue;
    results.push({
      kind: "private",
      id: booking.id,
      booking,
      slots,
      title: bookingContact(school, booking)?.name ?? booking.id,
      locked: sessions.some(delivered),
    });
  }
  for (const course of school.courses) {
    if (!course.published || course.instructorId !== instructor.id) continue;
    const slots = course.sessions.filter(overlapsReport);
    if (!slots.length) continue;
    const roster = bookings.filter((item) => item.courseId === course.id);
    results.push({
      kind: "course",
      id: course.id,
      course,
      roster,
      slots,
      title: course.name,
      locked: roster.some((item) => isAwaitingCheckout(school, item.id)),
    });
  }
  return results.sort((a, b) => a.slots[0].start - b.slots[0].start);
}

export function replacementOptions(school: Snapshot, lesson: AffectedLesson) {
  if (lesson.locked) return [];
  const first = lesson.slots[0];
  const subject =
    lesson.kind === "private"
      ? lesson.booking
      : {
          ...courseLesson(lesson.course, first),
          courseId: lesson.course.id,
          customerId: "",
          preferredInstructorId: null,
          participants: lesson.roster.flatMap(
            (booking) => booking.participants,
          ),
        };
  const choices = recommendations(school, subject);
  const sessions =
    lesson.kind === "private"
      ? privateSessions(lesson.booking)
      : lesson.course.sessions;
  const eligible = new Set(
    preservePrivateCapacity(
      school,
      sessions,
      choices.map(({ instructor }) => instructor.id),
      lesson.kind === "private" ? lesson.id : undefined,
    ),
  );
  return choices.filter(({ instructor }) => eligible.has(instructor.id));
}
