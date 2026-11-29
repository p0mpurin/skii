import { randomUUID } from "node:crypto";
import {
  fullName,
  participantId,
  active,
  clock,
  paymentDay,
  paymentInfo,
  type BookingInput,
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
  productAgeIssue,
  recommendations,
  requireRule,
  schedulingUpdate,
  validDate,
  voucher,
  overlaps,
  windowOf,
} from "./rules";
import { seed } from "./seed";
import {
  bookingAmounts,
  isAwaitingCheckout,
  type Allocation,
} from "./office-model";
import { queueBooking, requestInfo } from "./communications";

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
export function recordPayment(
  s: Snapshot,
  r: Reservation,
  cents: number,
  kind: Payment["kind"],
  method: Payment["method"],
  allocation?: Allocation,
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
    allocation,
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
) {
  requireRule(
    !isAwaitingCheckout(s, r.id),
    "Wait for checkout to finish before moving this reservation.",
  );
  const { instructorId, date, start, duration } = r;
  const next = schedulingUpdate(s, r, change);
  Object.assign(r, next);
  if (date !== r.date || start !== r.start) r.absences = [];
  if (
    date !== r.date ||
    start !== r.start ||
    duration !== r.duration ||
    instructorId !== r.instructorId
  )
    queueBooking(s, r, true);
  log(
    s,
    instructorId !== change.instructorId
      ? "Instructor assignment updated"
      : "Lesson rescheduled",
    r.id + " · " + change.date + " " + clock(change.start),
    r.id,
  );
}
export function reserveBooking(
  s: Snapshot,
  input: BookingInput,
  token: string,
) {
  const r = fromBooking(s, input, "SO-" + s.nextNumber, token, now());
  const { id, taxCode, firstName, lastName, name, email, phone, language } =
    input.customer;
  const named =
    firstName && lastName ? fullName(firstName, lastName) : { name };
  const matches = s.customers.filter(
    (c) =>
      c.email.toLowerCase() === email.toLowerCase() &&
      c.name.toLowerCase() === named.name.toLowerCase(),
  );
  const customerByCode = taxCode
    ? s.customers.find((c) => c.taxCode === taxCode)
    : undefined;
  let customer = id
    ? s.customers.find((c) => c.id === id)
    : taxCode
      ? customerByCode
      : matches.length === 1
        ? matches[0]
        : undefined;
  if (customer && taxCode) {
    requireRule(
      id || customer.name.toLowerCase() === named.name.toLowerCase(),
      "This codice fiscale already has a different name. Select the saved customer to continue.",
    );
    requireRule(
      !customer.taxCode || customer.taxCode === taxCode,
      "This customer has a different codice fiscale.",
    );
    requireRule(
      !customerByCode || customerByCode.id === customer.id,
      "This codice fiscale belongs to another customer.",
    );
    customer.taxCode = taxCode;
  }
  r.participants = r.participants.map((person) => ({
    ...person,
    id: randomUUID(),
  }));
  if (input.customer.id) requireRule(customer, "Customer not found.");
  const existing = !!customer;
  if (!customer) {
    customer = {
      id: randomUUID(),
      ...named,
      email,
      phone,
      language,
      taxCode,
      notes: "",
      family: [],
    } satisfies Customer;
    s.customers.push(customer);
  }
  r.customerId = customer.id;
  r.contact = input.customer.id
    ? {
        name: customer.name,
        email: customer.email,
        phone: customer.phone,
        language: customer.language,
      }
    : { name: named.name, email, phone, language };
  for (const person of existing && input.source === "Online storefront"
    ? []
    : r.participants)
    if (
      person.name !== customer.name &&
      !customer.family.some((f) => f.name === person.name)
    )
      customer.family.push({
        name: person.name,
        firstName: person.firstName,
        lastName: person.lastName,
        age: person.age,
        level: person.level,
        language: person.language,
        sex: person.sex,
      });
  s.nextNumber++;
  s.reservations.unshift(r);
  log(
    s,
    input.source === "Online storefront"
      ? "Online reservation created"
      : "Reservation created",
    customer.name + " · " + r.id,
    r.id,
  );
  return r;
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
      const online = input.source === "Online storefront";
      requireRule(
        !online || s.demo,
        "Online reservations must be paid through Stripe Checkout.",
      );
      requireRule(
        !online || input.checkout === "Full",
        "Pay the full total to reserve this lesson.",
      );
      requireRule(
        online || input.deskPaymentMethod,
        "Select the method used for the full desk payment.",
      );
      if (online) simulatedPayments.charge(1, input.simulateFailure);
      const r = reserveBooking(s, input, token);
      const amounts = bookingAmounts(s, r, online ? "Simulation" : "Desk");
      recordPayment(
        s,
        r,
        r.total,
        "Payment",
        online ? "Simulated card" : input.deskPaymentMethod!,
        amounts,
      );
      queueBooking(s, r);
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
      requireRule(
        !isAwaitingCheckout(s, r.id),
        "Wait for checkout to finish before changing this reservation.",
      );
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
      if (original !== r.status && r.status === "Confirmed") queueBooking(s, r);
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
      const product = s.products.find((p) => p.id === r.productId);
      const ageIssue = product && productAgeIssue(product, mutation.people);
      requireRule(!ageIssue, ageIssue ?? "Check participant ages.");
      r.participants = mutation.people.map((p, index) => ({
        ...p,
        sex: p.sex ?? r.participants[index]?.sex,
        id: participantId(r, index),
      }));
      log(s, "Participants updated", r.id, r.id);
      return { message: "Participants saved", id: r.id };
    }
    case "move": {
      const r = booking(s, mutation.id);
      requireRule(
        !isAwaitingCheckout(s, r.id),
        "Wait for checkout to finish before moving participants.",
      );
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
      r.participants = r.participants.map((p, index) => ({
        ...p,
        id: participantId(r, index),
      }));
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
        absences: [],
      };
      if (moving.length === r.participants.length) Object.assign(r, patch);
      else {
        const newId = "SO-" + s.nextNumber++;
        const moved = {
          ...r,
          ...patch,
          id: newId,
          voucher: randomUUID(),
          total: to.price,
          createdAt: now(),
        };
        r.participants = r.participants.filter((_, n) => n !== index);
        r.absences = r.absences?.filter(
          (entry) => entry.participantId !== moving[0].id,
        );
        r.total -= to.price;
        requireRule(
          !s.payments.some(
            (p) =>
              p.reservationId === r.id &&
              p.allocation &&
              p.allocation.provider !== "Desk",
          ),
          "Move the full booking together so the online payment remains attached.",
        );
        const split = s.payments
          .filter((p) => p.reservationId === r.id)
          .map((p) => {
            const cents = Math.trunc(p.cents / (r.participants.length + 1));
            p.cents -= cents;
            const allocation = p.allocation
              ? { ...p.allocation, gross: cents, school: cents }
              : undefined;
            if (p.allocation)
              p.allocation = {
                ...p.allocation,
                gross: p.cents,
                school: p.cents,
              };
            return {
              ...p,
              id: randomUUID(),
              reservationId: newId,
              cents,
              allocation,
            };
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
      requireRule(
        !isAwaitingCheckout(s, r.id),
        "This reservation has an open checkout.",
      );
      requireRule(
        !s.payments.some(
          (p) => p.reservationId === r.id && p.method === "Stripe Connect",
        ),
        "Manage Stripe payments and refunds in Stripe.",
      );
      requireRule(
        mutation.kind !== "Deposit",
        "SkiOffice requires full payments.",
      );
      const info = paymentInfo(s, r);
      requireRule(
        mutation.kind === "Refund" || mutation.cents === info.due,
        "Record the full outstanding amount.",
      );
      const charge = s.payments.find(
        (p) =>
          p.reservationId === r.id && p.allocation?.provider === "Simulation",
      )?.allocation;
      const fee =
        mutation.kind === "Refund" &&
        charge &&
        mutation.cents === info.paid &&
        !info.entries.some((p) => p.kind === "Refund")
          ? -charge.fee
          : 0;
      const share =
        mutation.kind === "Refund" ? -mutation.cents : mutation.cents;
      recordPayment(s, r, mutation.cents, mutation.kind, mutation.method, {
        gross: share + fee,
        fee,
        school: share,
        provider: charge ? "Simulation" : "Desk",
      });
      return { message: "Payment ledger updated", id: r.id };
    }
    case "instructor": {
      const person = mutation.instructor;
      const saved = s.instructors.find((i) => i.id === person.id);
      person.taxCode ??= saved?.taxCode;
      if (person.firstName && person.lastName)
        Object.assign(person, fullName(person.firstName, person.lastName));
      requireRule(
        !person.taxCode ||
          !s.instructors.some(
            (i) => i.id !== person.id && i.taxCode === person.taxCode,
          ),
        "This codice fiscale belongs to another instructor.",
      );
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
      const saved = s.customers.find((person) => person.id === c.id);
      c.taxCode ??= saved?.taxCode;
      if (c.firstName && c.lastName)
        Object.assign(c, fullName(c.firstName, c.lastName));
      requireRule(
        !c.taxCode ||
          !s.customers.some((x) => x.id !== c.id && x.taxCode === c.taxCode),
        "This codice fiscale belongs to another customer.",
      );
      upsert(s.customers, c);
      return { message: "Customer saved", id: c.id };
    }
    case "course": {
      const c = mutation.course;
      const previous = s.courses.find((x) => x.id === c.id);
      requireRule(
        new Set(c.sessions.map((slot) => slot.id)).size === c.sessions.length,
        "Course session identifiers must be unique.",
      );
      const unchangedSlots = new Set(
        previous?.sessions
          .filter((old) =>
            c.sessions.some(
              (slot) =>
                slot.id === old.id &&
                slot.date === old.date &&
                slot.start === old.start,
            ),
          )
          .map((slot) => slot.id),
      );

      requireRule(
        !s.reservations.some(
          (r) => r.courseId === c.id && isAwaitingCheckout(s, r.id),
        ),
        "Wait for open checkouts before changing this course.",
      );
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
          absences: r.absences?.filter((entry) =>
            unchangedSlots.has(entry.sessionId),
          ),
        });
      log(s, "Group course saved", c.name);
      return { message: "Course saved", id: c.id };
    }
    case "product": {
      const p = mutation.product;
      requireRule(
        (p.minAge ?? 3) <= (p.maxAge ?? 110),
        "Check the lesson age range.",
      );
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
    case "invoice": {
      const invoice = mutation.invoice;
      requireRule(
        invoice.tax <= invoice.total,
        "VAT cannot exceed the invoice total.",
      );
      requireRule(
        !s.office.invoices.some(
          (i) =>
            i.id !== invoice.id &&
            i.number.toLowerCase() === invoice.number.toLowerCase() &&
            i.date.slice(0, 4) === invoice.date.slice(0, 4),
        ),
        "An invoice with this number already exists for the year.",
      );
      if (invoice.reservationId) booking(s, invoice.reservationId);
      upsert(s.office.invoices, invoice);
      log(
        s,
        "Invoice register updated",
        invoice.number,
        invoice.reservationId || undefined,
      );
      return { message: "Invoice saved", id: invoice.id };
    }
    case "request-info": {
      const r = booking(s, mutation.id);
      requestInfo(s, r, mutation.fields);
      log(s, "Customer information requested", r.id, r.id);
      return { message: "Information request queued", id: r.id };
    }
    case "reset": {
      requireRule(s.demo, "Demonstration mode is disabled.");
      Object.assign(s, seed());
      return { message: "Demonstration data reset" };
    }
  }
}
