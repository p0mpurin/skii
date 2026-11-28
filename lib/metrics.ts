import {
  active,
  allocation,
  formatDay,
  paymentInfo,
  shiftDate,
  weekday,
  paymentDay,
  type Snapshot,
} from "./model";
import { isAwaitingCheckout } from "./office-model";
import { assignments, groupSeats, schedulingWarning } from "./rules";

export function ops(s: Snapshot, day = paymentDay(s)) {
  const reservations = s.reservations.filter(
    (r) => r.date === day && active(r) && !isAwaitingCheckout(s, r.id),
  );
  const courses = s.courses
    .filter((c) => c.published)
    .flatMap((c) =>
      c.sessions
        .filter((slot) => slot.date === day)
        .map((slot) => ({ ...slot, course: c })),
    );
  const privateLessons = reservations.filter((r) => !r.courseId);
  const unassigned = s.reservations.filter(
    (r) =>
      r.date >= day &&
      !isAwaitingCheckout(s, r.id) &&
      !r.courseId &&
      !r.instructorId &&
      active(r) &&
      r.status !== "Completed",
  );
  const warnings = s.reservations.filter(
    (r) => r.date >= day && allocation(s, r) && schedulingWarning(s, r),
  );
  const available = s.instructors.filter(
    (i) =>
      i.active &&
      i.shifts.some(
        (sh) =>
          sh.weekday === weekday(day) &&
          !i.blocks.some(
            (b) => b.date === day && b.start <= sh.start && b.end >= sh.end,
          ),
      ),
  );
  const onSnow = available.filter(
    (i) => assignments(s, i.id, day).length > 0,
  ).length;
  const due = s.reservations
    .filter((r) => active(r) && !isAwaitingCheckout(s, r.id))
    .reduce((sum, r) => sum + paymentInfo(s, r).due, 0);
  const revenue = s.payments
    .filter((p) => p.businessDate === day)
    .reduce((sum, p) => sum + p.cents, 0);
  const upcoming = s.reservations.filter(
    (r) => r.date > day && active(r),
  ).length;
  return {
    reservations,
    courses,
    privateLessons,
    unassigned,
    warnings,
    available,
    onSnow,
    due,
    revenue,
    upcoming,
    lessons: privateLessons.length + courses.length,
  };
}
export function revenueSeries(s: Snapshot, end: string, length: number) {
  return Array.from({ length }, (_, i) => {
    const day = shiftDate(end, i - length + 1);
    const transactions = s.payments.filter((p) => p.businessDate === day);
    const amount = (group: boolean) =>
      transactions
        .filter(
          (p) =>
            !!s.reservations.find((r) => r.id === p.reservationId)?.courseId ===
            group,
        )
        .reduce((sum, p) => sum + p.cents, 0) / 100;
    return {
      day,
      label: formatDay(day, { weekday: "short" }),
      short: formatDay(day),
      private: amount(false),
      group: amount(true),
    };
  });
}
export function capacity(s: Snapshot) {
  const courses = s.courses.filter(
    (c) => c.published && c.sessions.at(-1)!.date >= s.settings.demoDate,
  );
  const total = courses.reduce((n, c) => n + c.max, 0);
  const free = courses.reduce((n, c) => n + groupSeats(s, c), 0);
  return {
    courses,
    total,
    booked: total - free,
    percent: total ? Math.round(((total - free) * 100) / total) : 0,
  };
}
