import { randomUUID } from "node:crypto";
import {
  active,
  clock,
  paymentDay,
  paymentInfo,
  type Customer,
  type Mutation,
  type Reservation,
  type Snapshot,
  type Voucher,
  type Payment,
} from "./model";
import {
  conflict,
  courseLesson,
  fromBooking,
  groupEligibility,
  groupSeats,
  recommendations,
  requireRule,
  schedulingUpdate,
  validDate,
  voucher,
  overlaps,
  windowOf,
} from "./rules";
import { seed } from "./seed";

const simulatedPayments = {
  charge(cents: number, fail = false) {
    requireRule(
      !fail,
      "The simulated payment was declined. You can retry without creating another reservation.",
    );
    return cents;
  },
};
export type MutationResult = {
  message: string;
  id?: string;
  voucher?: Voucher;
};
const now = () => new Date().toISOString();
function log(
  s: Snapshot,
  title: string,
  detail: string,
  reservationId?: string,
) {
  s.activity.unshift({
    id: randomUUID(),
    title,
    detail,
    reservationId,
    at: now(),
  });
}
function booking(s: Snapshot, id: string) {
  const r = s.reservations.find((r) => r.id === id);
  requireRule(r, "Reservation not found.");
  return r;
}
function upsert<T extends { id: string }>(records: T[], value: T) {
  const index = records.findIndex((x) => x.id === value.id);
  if (index < 0) records.push(value);
  else records[index] = value;
}
function recordPayment(
  s: Snapshot,
  r: Reservation,
  cents: number,
  kind: Payment["kind"],
  method: Payment["method"],
) {
  const info = paymentInfo(s, r);
  requireRule(
    Number.isSafeInteger(cents) && cents > 0,
    "Enter a positive payment amount.",
  );
  requireRule(
    kind === "Refund" ? cents <= info.paid : cents <= info.due,
    kind === "Refund"
      ? "The refund is greater than the amount paid."
      : "The payment exceeds the outstanding balance.",
  );
  s.payments.push({
    id: randomUUID(),
    reservationId: r.id,
    cents: kind === "Refund" ? -cents : cents,
    kind,
    method,
    at: now(),
    businessDate: paymentDay(s),
  });
  log(
    s,
    kind === "Refund" ? "Refund recorded" : "Payment recorded",
    r.id,
    r.id,
  );
}
function schedule(
  s: Snapshot,
  r: Reservation,
  change: Pick<Reservation, "instructorId" | "date" | "start" | "duration">,
  keepUndo = true,
) {
  const { instructorId, date, start, duration } = r;
  const next = schedulingUpdate(s, r, change);
  if (keepUndo)
    s.scheduleUndo.push({
      id: r.id,
      before: { instructorId, date, start, duration },
      after: change,
    });
  Object.assign(r, next);
  log(
    s,
    instructorId !== change.instructorId
      ? "Instructor assignment updated"
      : "Lesson rescheduled",
    r.id + " · " + change.date + " " + clock(change.start),
    r.id,
  );
}
export function applyMutation(
  s: Snapshot,
  mutation: Mutation,
  key?: string,
): MutationResult {
  switch (mutation.type) {
    case "booking": {
      const input = mutation.input;
      const token = key ?? randomUUID();
      const existing = s.reservations.find((r) => r.voucher === token);
      if (existing)
        return {
          message: "Reservation saved",
          id: existing.id,
          voucher: voucher(s, existing),
        };
      const r = fromBooking(s, input, "PS-" + s.nextNumber, token, now());
      const online = input.source === "Online storefront";
      requireRule(!online || input.checkout, "Select a payment option.");
      const deposit = input.checkout === "Deposit";
      const cents = input.checkout
        ? simulatedPayments.charge(
            deposit
              ? Math.max(1, Math.round((r.total * s.settings.deposit) / 100))
              : r.total,
            s.demo && input.simulateFailure,
          )
        : 0;
      let c = input.customer.id
        ? s.customers.find((c) => c.id === input.customer.id)
        : s.customers.find(
            (c) => c.email.toLowerCase() === input.customer.email.toLowerCase(),
          );
      if (input.customer.id) requireRule(c, "Customer not found.");
      if (!c) {
        c = {
          id: randomUUID(),
          name: input.customer.name,
          email: input.customer.email,
          phone: input.customer.phone,
          language: input.customer.language,
          notes: "",
          family: [],
        };
        s.customers.push(c);
      }
      r.customerId = c.id;
      for (const p of r.participants)
        if (p.name !== c.name && !c.family.some((f) => f.name === p.name))
          c.family.push(p);
      s.nextNumber++;
      s.reservations.unshift(r);
      if (cents)
        recordPayment(
          s,
          r,
          cents,
          deposit ? "Deposit" : "Payment",
          "Simulated card",
        );
      log(
        s,
        online ? "New online reservation" : "Reservation created",
        `${c.name} · ${r.id}`,
        r.id,
      );
      return {
        message: "Reservation created",
        id: r.id,
        voucher: voucher(s, r),
      };
    }
    case "schedule": {
      const { id, date, start, duration, instructorId } = mutation;
      schedule(s, booking(s, id), { date, start, duration, instructorId });
      return { message: "Schedule updated", id };
    }
    case "undo": {
      const entry = s.scheduleUndo.at(-1);
      requireRule(entry, "There are no scheduling changes to undo.");
      const r = booking(s, entry.id);
      requireRule(
        Object.entries(entry.after).every(
          ([k, v]) => r[k as keyof Reservation] === v,
        ),
        "This reservation has been changed since the operation.",
      );
      schedule(s, r, entry.before, false);
      s.scheduleUndo.pop();
      return { message: "Scheduling change undone", id: r.id };
    }
    case "bulk": {
      let count = 0;
      const unique = [...new Set(mutation.ids)]
        .map((id) => booking(s, id))
        .filter(
          (r) =>
            !r.courseId &&
            !r.instructorId &&
            active(r) &&
            r.status !== "Completed",
        );
      for (const r of unique) {
        for (const { instructor } of recommendations(s, r)) {
          try {
            schedule(s, r, {
              instructorId: instructor.id,
              start: r.start,
              date: r.date,
              duration: r.duration,
            });
            count++;
            break;
          } catch (error) {
            if (!(error instanceof Error)) throw error;
          }
        }
      }
      return { message: `Assigned ${count} of ${unique.length} reservations` };
    }
    case "status": {
      const r = booking(s, mutation.id);
      const original = r.status;
      r.status = mutation.status;
      if (!active({ ...r, status: original }) && active(r)) {
        const course = s.courses.find((c) => c.id === r.courseId);
        if (course)
          requireRule(
            groupSeats(s, course) >= 0 &&
              s.reservations
                .filter((x) => x.courseId === course.id && active(x))
                .reduce((n, x) => n + x.participants.length, 0) <= course.max,
            "This course is full.",
          );
        else
          schedulingUpdate(
            s,
            { ...r, status: "Confirmed" },
            {
              instructorId: r.instructorId,
              date: r.date,
              start: r.start,
              duration: r.duration,
            },
          );
      }
      log(s, "Reservation " + r.status.toLowerCase(), r.id, r.id);
      return { message: "Reservation status updated", id: r.id };
    }
    case "notes": {
      const r = booking(s, mutation.id);
      r.notes = mutation.notes;
      log(s, "Internal notes updated", r.id, r.id);
      return { message: "Notes saved", id: r.id };
    }
    case "participants": {
      const r = booking(s, mutation.id);
      const c = s.courses.find((c) => c.id === r.courseId);
      requireRule(
        mutation.people.length === r.participants.length,
        "Move participants through course roster tools to change group enrollment.",
      );
      if (c)
        requireRule(
          !groupEligibility(c, mutation.people),
          groupEligibility(c, mutation.people) ?? "Invalid participant.",
        );
      r.participants = mutation.people;
      log(s, "Participants updated", r.id, r.id);
      return { message: "Participants saved", id: r.id };
    }
    case "move": {
      const r = booking(s, mutation.id);
      const from = s.courses.find((c) => c.id === r.courseId);
      const to = s.courses.find((c) => c.id === mutation.courseId);
      requireRule(
        from &&
          to &&
          to.id !== from.id &&
          to.published &&
          to.discipline === from.discipline &&
          to.level === from.level &&
          active(r),
        "Choose a compatible published course.",
      );
      const index = mutation.participantIndex;
      const moving =
        index === undefined ? r.participants : [r.participants[index]];
      requireRule(moving.every(Boolean), "Participant not found.");
      requireRule(
        groupSeats(s, to) >= moving.length,
        "The destination course does not have enough seats.",
      );
      requireRule(
        !groupEligibility(to, moving),
        groupEligibility(to, moving) ?? "Invalid participant.",
      );
      requireRule(
        from.price === to.price,
        "Move to a course with the same price to preserve the payment ledger.",
      );
      const patch = {
        courseId: to.id,
        date: to.sessions[0].date,
        start: to.sessions[0].start,
        duration: to.sessions[0].duration,
        locationId: to.locationId,
        participants: moving,
      };
      if (moving.length === r.participants.length) Object.assign(r, patch);
      else {
        const newId = "PS-" + s.nextNumber++;
        const moved = {
          ...r,
          ...patch,
          id: newId,
          voucher: randomUUID(),
          total: to.price,
          createdAt: now(),
        };
        r.participants = r.participants.filter((_, n) => n !== index);
        r.total -= to.price;
        const split = s.payments
          .filter((p) => p.reservationId === r.id)
          .map((p) => {
            const cents = Math.trunc(p.cents / (r.participants.length + 1));
            p.cents -= cents;
            return { ...p, id: randomUUID(), reservationId: newId, cents };
          });
        s.payments.push(...split.filter((p) => p.cents !== 0));
        s.reservations.unshift(moved);
        log(s, "Participant moved to " + to.name, newId, newId);
      }
      log(s, "Group enrollment moved", to.name, r.id);
      return { message: "Group enrollment moved", id: r.id };
    }
    case "payment": {
      const r = booking(s, mutation.id);
      recordPayment(s, r, mutation.cents, mutation.kind, mutation.method);
      return { message: "Payment ledger updated", id: r.id };
    }
    case "instructor": {
      upsert(s.instructors, mutation.instructor);
      log(s, "Instructor profile updated", mutation.instructor.name);
      return { message: "Instructor saved", id: mutation.instructor.id };
    }
    case "absence": {
      const i = s.instructors.find((i) => i.id === mutation.instructorId);
      requireRule(i, "Instructor not found.");
      upsert(i.blocks, mutation.block);
      log(
        s,
        "Instructor absence registered",
        i.name + " · " + mutation.block.date,
      );
      return {
        message: "Absence recorded. Affected reservations are flagged.",
        id: i.id,
      };
    }
    case "remove-absence": {
      const i = s.instructors.find((i) => i.id === mutation.instructorId);
      requireRule(i, "Instructor not found.");
      i.blocks = i.blocks.filter((b) => b.id !== mutation.id);
      return { message: "Absence removed", id: i.id };
    }
    case "customer": {
      const c: Customer = mutation.customer;
      requireRule(
        !s.customers.some(
          (x) =>
            x.id !== c.id && x.email.toLowerCase() === c.email.toLowerCase(),
        ),
        "This email already belongs to a customer.",
      );
      upsert(s.customers, c);
      return { message: "Customer saved", id: c.id };
    }
    case "course": {
      const c = mutation.course;
      const previous = s.courses.find((x) => x.id === c.id);
      const enrollments = s.reservations.filter(
        (r) => r.courseId === c.id && active(r),
      );
      requireRule(
        c.min <= c.max && c.minAge <= c.maxAge,
        "Check capacity and age limits.",
      );
      requireRule(
        s.settings.locations.some((l) => l.id === c.locationId),
        "Choose a course location.",
      );
      requireRule(
        enrollments.reduce((n, r) => n + r.participants.length, 0) <= c.max,
        "Capacity is below the number already enrolled.",
      );
      requireRule(
        enrollments.every((r) => !groupEligibility(c, r.participants)),
        "The updated course requirements exclude an enrolled participant.",
      );
      c.sessions.sort(
        (a, b) => a.date.localeCompare(b.date) || a.start - b.start,
      );
      requireRule(
        c.sessions.every(
          (slot, index) =>
            validDate(slot.date) &&
            slot.start >= s.settings.open &&
            slot.start + slot.duration <= s.settings.close &&
            !c.sessions
              .slice(0, index)
              .some(
                (other) =>
                  other.date === slot.date &&
                  overlaps(windowOf(other), windowOf(slot)),
              ),
        ),
        "Course sessions overlap or fall outside school hours.",
      );
      if (c.instructorId) {
        const instructor = s.instructors.find((i) => i.id === c.instructorId);
        requireRule(instructor, "Instructor not found.");
        for (const slot of c.sessions) {
          const issue = conflict(s, instructor, courseLesson(c, slot));
          requireRule(!issue, issue ?? "Instructor unavailable.");
        }
      }
      if (previous && enrollments.length)
        requireRule(
          c.discipline === previous.discipline,
          "Discipline is fixed once a course has enrollments.",
        );
      upsert(s.courses, c);
      for (const r of enrollments)
        Object.assign(r, {
          date: c.sessions[0].date,
          start: c.sessions[0].start,
          duration: c.sessions[0].duration,
          locationId: c.locationId,
        });
      log(s, "Group course saved", c.name);
      return { message: "Course saved", id: c.id };
    }
    case "product": {
      const p = mutation.product;
      requireRule(
        p.earliest < p.latest &&
          p.durations.every((d) => p.earliest + d <= p.latest),
        "Product hours must accommodate its durations.",
      );
      requireRule(
        !s.reservations.some(
          (r) => r.productId === p.id && r.discipline !== p.discipline,
        ),
        "Discipline is fixed once a product has reservations.",
      );
      upsert(s.products, p);
      return { message: "Lesson product saved", id: p.id };
    }
    case "settings": {
      requireRule(
        mutation.settings.open < mutation.settings.close &&
          validDate(mutation.settings.demoDate),
        "Check the opening hours and demonstration date.",
      );
      requireRule(
        new Set(mutation.settings.locations.map((l) => l.id)).size ===
          mutation.settings.locations.length,
        "Location identifiers must be unique.",
      );
      requireRule(
        [...s.reservations, ...s.courses].every((r) =>
          mutation.settings.locations.some((l) => l.id === r.locationId),
        ),
        "Locations with existing reservations or courses must be retained.",
      );
      s.settings = mutation.settings;
      return { message: "School settings saved" };
    }
    case "reset": {
      requireRule(s.demo, "Demonstration mode is disabled.");
      Object.assign(s, seed());
      return { message: "Demonstration data reset" };
    }
  }
}
