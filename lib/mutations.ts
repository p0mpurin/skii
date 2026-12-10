import { randomUUID } from "node:crypto";
import {
  fullName,
  participantId,
  active,
  clock,
  paymentDay,
  paymentInfo,
  privateSessions,
  type BookingInput,
  type Customer,
  type Assignment,
  type Mutation,
  type Reservation,
  type Snapshot,
  type Voucher,
  type Payment,
  type CashEntry,
  type DeskMethod,
  type MethodChange,
  deskMethods,
  accountCredit,
  deskStamp,
  isPaidBlock,
  shiftDate,
  weekday,
  euro,
} from "./model";
import { shiftSummary } from "./takings";
import {
  conflict,
  courseLesson,
  fromBooking,
  channelRate,
  groupEligibility,
  groupSeats,
  productAgeIssue,
  recommendations,
  preservePrivateCapacity,
  privateWindow,
  requireRule,
  schedulingUpdate,
  validDate,
  voucher,
  overlaps,
  windowOf,
  assignments,
  seasonDate,
  seasonMessage,
} from "./rules";
import { seed } from "./seed";
import { affectedLessons, replacementOptions } from "./instructor-absences";
import { invoiceXml } from "./fiscal-invoice";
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
    at: deskStamp(s),
    businessDate: paymentDay(s),
    // Desk payments are stamped with the signed-in staff member by the API.
    ...(method === "Stripe Connect" || method === "Simulated card"
      ? { operator: "Online" }
      : {}),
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
  requireRule(
    (r.packageDays ?? 1) === 1 ||
      !s.office.deliveries?.some((item) =>
        privateSessions(r).some(
          (slot) =>
            slot.id === item.sessionId &&
            slot.date === item.date &&
            slot.start === item.start,
        ),
      ),
    "A private package with delivered lessons cannot be moved as a whole.",
  );
  const next = schedulingUpdate(s, r, change);
  Object.assign(r, next);
  if (date !== r.date || start !== r.start) {
    r.absences = [];
    r.checkIns = [];
  }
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
/**
 * Apply a reviewed auto-assign plan, all or nothing. Every change is made
 * before any is checked, because one lesson may take the place of another.
 */
function assign(s: Snapshot, items: Assignment[]) {
  const stale = "The calendar has changed. Open auto-assign again.";
  requireRule(
    new Set(items.map((item) => item.id)).size === items.length,
    "Each lesson can be assigned once.",
  );
  const changes = items.map((item) => {
    const i = s.instructors.find((x) => x.id === item.instructorId);
    requireRule(i, "Instructor not found.");
    if (item.kind === "course") {
      const course = s.courses.find((c) => c.id === item.id);
      requireRule(
        course?.published && course.instructorId === item.from,
        stale,
      );
      course.instructorId = i.id;
      return { i, course };
    }
    const r = booking(s, item.id);
    requireRule(
      !r.courseId &&
        active(r) &&
        r.status !== "Completed" &&
        r.instructorId === item.from &&
        !isAwaitingCheckout(s, r.id),
      stale,
    );
    const { date = r.date, start = r.start } = item;
    const moved = date !== r.date || start !== r.start;
    requireRule(
      !privateSessions(r).some((slot) =>
        s.office.deliveries?.some((done) => done.sessionId === slot.id),
      ),
      "A delivered lesson cannot be reassigned.",
    );
    if (moved) {
      const product = s.products.find((p) => p.id === r.productId);
      requireRule(product, "Lesson product not found.");
      privateWindow(s, product, date, start, r.duration, true);
      requireRule(date === r.date || seasonDate(s, date), seasonMessage(s));
      r.absences = [];
      r.checkIns = [];
    }
    Object.assign(r, { date, start, instructorId: i.id });
    return { i, r };
  });
  for (const { i, r, course } of changes) {
    const issue = course
      ? course.sessions
          .map((slot) => conflict(s, i, courseLesson(course, slot)))
          .find(Boolean)
      : conflict(s, i, r);
    requireRule(!issue, issue ?? stale);
  }
  for (const { i, r, course } of changes) {
    if (r) queueBooking(s, r, true);
    log(
      s,
      "Instructor assignment updated",
      r
        ? r.id + " · " + r.date + " " + clock(r.start) + " · " + i.name
        : course.name + " · " + i.name,
      r?.id,
    );
  }
}
/** Details the school insists on before the desk may sell. */
function requireCustomerDetails(s: Snapshot, input: BookingInput) {
  const saved = s.customers.find((c) => c.id === input.customer.id);
  const needs = s.settings.requiredFields ?? [];
  requireRule(
    !needs.includes("phone") || input.customer.phone || saved?.phone,
    "Enter the paying customer’s phone number.",
  );
  const address = input.customer.address;
  requireRule(
    !needs.includes("address") ||
      (address?.street && address.city) ||
      (saved?.address?.street && saved.address.city),
    "Enter the paying customer’s street and town.",
  );
  requireRule(
    !s.settings.requirePrivacy ||
      input.customer.privacy ||
      saved?.consent?.privacyAt,
    "Record the customer’s privacy consent.",
  );
}
function saveCustomerDetails(
  s: Snapshot,
  customerId: string,
  input: BookingInput,
) {
  const customer = s.customers.find((c) => c.id === customerId);
  if (!customer) return;
  const { address, hotel, nationality, privacy, marketing } = input.customer;
  if (address && Object.values(address).some(Boolean))
    customer.address = address;
  if (hotel) customer.hotel = hotel;
  if (nationality) customer.nationality = nationality;
  if (privacy || marketing !== undefined)
    customer.consent = {
      privacyAt:
        customer.consent?.privacyAt ?? (privacy ? deskStamp(s) : undefined),
      marketing: marketing ?? customer.consent?.marketing,
    };
  for (const person of input.participants) {
    const member = customer.family.find((f) => f.name === person.name);
    if (member && person.birthYear) member.birthYear = person.birthYear;
  }
}
export function reserveBooking(
  s: Snapshot,
  input: BookingInput,
  token: string,
) {
  const r = fromBooking(s, input, "SO-" + s.nextNumber, token, now());
  const { id, firstName, lastName, name, email, phone, language } =
    input.customer;
  // Guests living abroad have no codice fiscale to give.
  const nonResident = !!input.customer.nonResident;
  const taxCode = nonResident ? undefined : input.customer.taxCode;
  const saved = id ? s.customers.find((c) => c.id === id) : undefined;
  requireRule(
    s.settings.requireTaxCode === false ||
      taxCode ||
      nonResident ||
      saved?.taxCode ||
      saved?.nonResident,
    "Enter the paying customer’s codice fiscale, or tick that they live outside Italy.",
  );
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
    skillCode:
      input.source === "Online storefront" ? undefined : person.skillCode,
    id: randomUUID(),
  }));
  if (input.customer.id) requireRule(customer, "Customer not found.");
  const existing = !!customer;
  if (customer && nonResident && !customer.taxCode) customer.nonResident = true;
  if (customer && taxCode) delete customer.nonResident;
  if (!customer) {
    customer = {
      id: randomUUID(),
      ...named,
      email,
      phone,
      language,
      taxCode,
      ...(nonResident ? { nonResident } : {}),
      notes: "",
      family: [],
    } satisfies Customer;
    s.customers.push(customer);
  }
  if (
    existing &&
    (id || customer.email.toLowerCase() === email.toLowerCase())
  ) {
    const profile = customer;
    for (const person of r.participants) {
      if (
        r.participants.filter(
          (item) => item.name === person.name && item.age === person.age,
        ).length !== 1
      )
        continue;
      const family = profile.family.filter(
        (item) => item.name === person.name && item.age === person.age,
      );
      if (family.length === 1) person.skillCode = family[0].skillCode;
      else if (person.name === profile.name)
        person.skillCode = profile.skillCode;
    }
  }
  if (s.settings.autoAssign && r.courseId) {
    const course = s.courses.find((item) => item.id === r.courseId);
    if (course && !course.instructorId) {
      const [match] = preservePrivateCapacity(
        s,
        course.sessions,
        recommendations(s, r).map(({ instructor }) => instructor.id),
      );
      if (match) course.instructorId = match;
    }
  }
  r.customerId = customer.id;
  r.smsOptIn = input.smsOptIn || undefined;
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

/** Who is making a change: their name, and whether they manage all cash. */
export type Actor = { name: string; manager: boolean };
const office: Actor = { name: "Office", manager: true };

function editableBy(
  s: Snapshot,
  actor: Actor,
  record: { operator?: string; at: string; businessDate: string },
) {
  if (actor.manager) return;
  requireRule(
    record.operator === actor.name && record.businessDate === paymentDay(s),
    "Only the office manager can correct another person's or an earlier day's takings.",
  );
  const closed = (s.office.shiftCloses ?? []).some(
    (c) =>
      c.operator === actor.name &&
      c.businessDate === record.businessDate &&
      c.closedAt >= record.at,
  );
  requireRule(
    !closed,
    "This shift is already closed. Ask the office manager to correct it.",
  );
}

export function applyMutation(
  s: Snapshot,
  mutation: Mutation,
  key?: string,
  actor: Actor = office,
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
        online || input.prepaidCode || input.deskPaymentMethod,
        "Select the method used for the full desk payment.",
      );
      requireRule(
        !online || (!input.discount && !input.extras?.length),
        "Discounts and extras are given at the desk.",
      );
      const extras = (input.extras ?? []).map((line) => {
        const service = s.settings.services?.find(
          (item) => item.id === line.serviceId && item.active,
        );
        requireRule(service, "This add-on service is not available.");
        return {
          serviceId: service.id,
          name: service.name,
          category: service.category,
          provider: service.provider,
          cents: service.price,
          quantity: line.quantity,
        };
      });
      if (!online) requireCustomerDetails(s, input);
      const extrasMethod = input.deskPaymentMethod;
      requireRule(
        !extras.length || (!!extrasMethod && extrasMethod !== "Account credit"),
        "Take payment for add-on services in cash, by card or by transfer.",
      );
      if (online) simulatedPayments.charge(1, input.simulateFailure);
      const r = reserveBooking(s, input, token);
      if (input.discount) {
        const { cents, reason } = input.discount;
        requireRule(
          cents < r.total,
          "The discount must be lower than the lesson price.",
        );
        requireRule(
          reason.trim().length >= 3,
          "Write why this discount was given.",
        );
        r.discount = { cents, reason: reason.trim(), listPrice: r.total };
        r.total -= cents;
        log(s, "Discount given", euro(cents) + " · " + reason.trim(), r.id);
      }
      if (extras.length) r.extras = extras;
      if (input.requested && r.instructorId) {
        r.requested = true;
        r.preferredInstructorId = r.instructorId;
      }
      if (!online) saveCustomerDetails(s, r.customerId, input);
      if (input.deskPaymentMethod === "Account credit") {
        requireRule(
          !input.prepaidCode,
          "Choose either the account credit or a voucher.",
        );
        requireRule(
          accountCredit(s, r.customerId) >= r.total,
          "The customer's account credit does not cover this booking.",
        );
      }
      if (input.prepaidCode) {
        requireRule(!online, "Use prepaid credits at the front desk.");
        const credit = s.office.prepaidCredits?.find(
          (item) => item.id === input.prepaidCode,
        );
        requireRule(credit, "Prepaid credit was not found.");
        const used = s.reservations.filter(
          (item) => item.prepaid?.id === credit.id && !item.prepaid.releasedAt,
        );
        const units = credit.productId ? (r.packageDays ?? 1) : 0;
        requireRule(
          credit.productId
            ? credit.productId === r.productId &&
                used.reduce((sum, item) => sum + item.prepaid!.units, units) <=
                  (credit.units ?? 0)
            : used.reduce((sum, item) => sum + item.prepaid!.cents, r.total) <=
                credit.issuedCents,
          "The credit does not cover this booking.",
        );
        r.prepaid = { id: credit.id, cents: r.total, units };
        log(s, "Prepaid credit redeemed", r.id, r.id);
      } else {
        const amounts = bookingAmounts(s, r, online ? "Simulation" : "Desk");
        recordPayment(
          s,
          r,
          r.total,
          "Payment",
          online ? "Simulated card" : input.deskPaymentMethod!,
          amounts,
        );
      }
      // Extras are collected for their providers, in the third-party register.
      const last = s.payments.at(-1);
      const soldAt = last?.reservationId === r.id ? last.at : deskStamp(s);
      for (const line of extras)
        (s.office.cashEntries ??= []).push({
          id: randomUUID(),
          kind: "Third-party",
          cents: line.cents * line.quantity,
          method: extrasMethod as DeskMethod,
          description:
            (line.quantity > 1 ? line.quantity + " x " : "") + line.name,
          customerId: r.customerId,
          reservationId: r.id,
          serviceId: line.serviceId,
          provider: line.provider,
          at: soldAt,
          businessDate: paymentDay(s),
          operator: actor.name,
        });
      queueBooking(s, r);
      return {
        message: "Reservation created",
        id: r.id,
        voucher: voucher(s, r),
      };
    }
    case "sale": {
      // Several lessons paid together: all are booked, or none.
      const saleId = key ?? randomUUID();
      const done = s.reservations.filter((r) => r.saleId === saleId);
      if (done.length) return { message: "Sale saved", id: done.at(-1)!.id };
      let customerId: string | undefined;
      let first: string | undefined;
      let voucherView: Voucher | undefined;
      for (const [index, item] of mutation.items.entries()) {
        requireRule(
          item.source !== "Online storefront" && !item.prepaidCode,
          "Sell prepaid and online bookings one at a time.",
        );
        const result = applyMutation(
          s,
          {
            type: "booking",
            input: customerId
              ? { ...item, customer: { ...item.customer, id: customerId } }
              : item,
          },
          saleId + "-" + index,
          actor,
        );
        const r = s.reservations.find((x) => x.id === result.id)!;
        r.saleId = saleId;
        for (const p of s.payments)
          if (p.reservationId === r.id) p.saleId = saleId;
        customerId = r.customerId;
        first ??= r.id;
        voucherView ??= result.voucher;
      }
      return { message: "Sale saved", id: first, voucher: voucherView };
    }
    case "schedule": {
      const { id, date, start, duration, instructorId } = mutation;
      schedule(s, booking(s, id), { date, start, duration, instructorId });
      return { message: "Schedule updated", id };
    }
    case "assign": {
      assign(s, mutation.items);
      return {
        message:
          mutation.items.length === 1
            ? "Instructor assigned"
            : "Instructors assigned",
      };
    }
    case "status": {
      const r = booking(s, mutation.id);
      requireRule(
        !isAwaitingCheckout(s, r.id),
        "Wait for checkout to finish before changing this reservation.",
      );
      const original = r.status;
      requireRule(
        !r.prepaid?.releasedAt || !active({ ...r, status: mutation.status }),
        "Rebook this cancelled lesson to reuse its returned credit.",
      );
      if (
        r.prepaid &&
        !r.prepaid.releasedAt &&
        mutation.status === "Cancelled"
      ) {
        const sessions = r.courseId
          ? (s.courses.find((item) => item.id === r.courseId)?.sessions ?? [])
          : privateSessions(r);
        requireRule(
          original !== "Completed" &&
            !s.office.deliveries?.some((item) =>
              sessions.some((slot) => slot.id === item.sessionId),
            ),
          "A delivered booking cannot return prepaid credit.",
        );
        r.prepaid.releasedAt = now();
      }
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
      requireRule(
        index === undefined || !r.prepaid,
        "Move the full prepaid booking together.",
      );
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
      const unitPrice = Math.trunc(r.total / r.participants.length);
      requireRule(
        unitPrice ===
          channelRate(
            to,
            to.price,
            r.salesPartner ? "Hotel / agency" : r.source,
            to.sessions[0].date,
          ),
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
          total: unitPrice,
          createdAt: now(),
        };
        r.participants = r.participants.filter((_, n) => n !== index);
        r.absences = r.absences?.filter(
          (entry) => entry.participantId !== moving[0].id,
        );
        r.total -= unitPrice;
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
              // Keep the original recorder; never credit the person moving it.
              operator: p.operator ?? "",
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
        !r.prepaid,
        "Cancel the booking to return unused credit to its voucher.",
      );
      requireRule(
        mutation.kind === "Refund" ||
          (active(r) &&
            (info.status === "Unpaid" || info.status === "Deposit paid")),
        "This reservation cannot accept another payment.",
      );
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
      if (saved) person.blocks = saved.blocks;
      upsert(s.instructors, person);
      log(s, "Instructor profile updated", mutation.instructor.name);
      return { message: "Instructor saved", id: mutation.instructor.id };
    }
    case "acknowledge-instructor-absence": {
      const report = s.office.instructorAbsenceReports?.find(
        (item) => item.id === mutation.id,
      );
      requireRule(report, "Absence report not found.");
      report.acknowledgedAt ??= now();
      return { message: "Absence marked reviewed", id: report.id };
    }
    case "replace-absent-instructor": {
      const report = s.office.instructorAbsenceReports?.find(
        (item) => item.id === mutation.reportId,
      );
      requireRule(report, "Absence report not found.");
      const lesson = affectedLessons(s, report).find(
        (item) => item.id === mutation.lessonId && item.kind === mutation.kind,
      );
      requireRule(lesson, "This lesson no longer needs a replacement.");
      requireRule(
        replacementOptions(s, lesson).some(
          ({ instructor }) => instructor.id === mutation.instructorId,
        ),
        "That instructor is no longer available for this assignment.",
      );
      if (lesson.kind === "private") {
        const { date, start, duration } = lesson.booking;
        schedule(s, lesson.booking, {
          instructorId: mutation.instructorId,
          date,
          start,
          duration,
        });
      } else {
        applyMutation(s, {
          type: "course",
          course: { ...lesson.course, instructorId: mutation.instructorId },
        });
        for (const enrollment of lesson.roster)
          queueBooking(s, enrollment, true);
      }
      return { message: "Replacement assigned", id: lesson.id };
    }
    case "absence": {
      const i = s.instructors.find((i) => i.id === mutation.instructorId);
      requireRule(i, "Instructor not found.");
      upsert(i.blocks, {
        ...mutation.block,
        rate: isPaidBlock(mutation.block) ? i.hourlyRate : undefined,
      });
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
    case "bulk-block": {
      const i = s.instructors.find((i) => i.id === mutation.instructorId);
      requireRule(i, "Instructor not found.");
      const { from, to, start, end, kind, weekdays } = mutation;
      requireRule(start < end, "End time must follow start time.");
      requireRule(
        validDate(from) && validDate(to) && from <= to,
        "Choose a valid date range.",
      );
      requireRule(seasonDate(s, from) && seasonDate(s, to), seasonMessage(s));
      let added = 0;
      let skipped = 0;
      for (let date = from; date <= to; date = shiftDate(date, 1)) {
        if (!weekdays.includes(weekday(date))) continue;
        // Never stack two blocks on the same hours.
        if (
          i.blocks.some(
            (b) => b.date === date && b.start < end && start < b.end,
          )
        ) {
          skipped++;
          continue;
        }
        i.blocks.push({
          id: randomUUID(),
          date,
          start,
          end,
          kind,
          reason: mutation.reason || kind,
          rate: isPaidBlock({ kind }) ? i.hourlyRate : undefined,
        });
        added++;
      }
      requireRule(added, "No day in this range is free to block.");
      requireRule(i.blocks.length <= 800, "Too many blocks for one season.");
      log(s, "Instructor time blocked", i.name + " · " + kind + " · " + added);
      return {
        message: skipped
          ? "Time blocked. Days that were already blocked were skipped."
          : "Time blocked",
        id: i.id,
      };
    }
    case "remove-blocks": {
      const i = s.instructors.find((i) => i.id === mutation.instructorId);
      requireRule(i, "Instructor not found.");
      const ids = new Set(mutation.ids);
      i.blocks = i.blocks.filter((b) => !ids.has(b.id));
      log(s, "Instructor blocks removed", i.name);
      return { message: "Blocks removed", id: i.id };
    }
    case "move-block": {
      const source = s.instructors.find((i) => i.id === mutation.instructorId);
      const target = s.instructors.find(
        (i) => i.id === mutation.toInstructorId,
      );
      requireRule(source && target, "Instructor not found.");
      const block = source.blocks.find((b) => b.id === mutation.id);
      requireRule(block, "This block no longer exists.");
      const { date, start, end } = mutation;
      requireRule(start < end, "End time must follow start time.");
      requireRule(validDate(date), "Choose a valid date.");
      requireRule(date === block.date || seasonDate(s, date), seasonMessage(s));
      requireRule(
        !target.blocks.some(
          (b) =>
            b.id !== block.id &&
            b.date === date &&
            b.start < end &&
            start < b.end,
        ),
        "This time is already blocked.",
      );
      requireRule(
        !assignments(s, target.id, date).some(
          (a) => a.start < end && start < a.start + a.duration,
        ),
        "Move the lesson at this time first.",
      );
      source.blocks = source.blocks.filter((b) => b.id !== block.id);
      target.blocks.push({
        ...block,
        date,
        start,
        end,
        rate: isPaidBlock(block) ? target.hourlyRate : undefined,
      });
      log(s, "Instructor block moved", target.name + " · " + date);
      return { message: "Block moved", id: block.id };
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
      c.skillCode = s.customers.find((item) => item.id === c.id)?.skillCode;
      // The profile form does not edit these: keep what the desk recorded.
      c.hotel ??= saved?.hotel;
      c.nationality ??= saved?.nationality;
      c.consent ??= saved?.consent;
      if (c.taxCode) delete c.nonResident;
      else c.nonResident ??= saved?.nonResident;
      if (c.address && !Object.values(c.address).some(Boolean))
        delete c.address;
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
        !(s.office.deliveries ?? []).some(
          (delivery) =>
            previous?.sessions.some((slot) => slot.id === delivery.sessionId) &&
            !c.sessions.some(
              (slot) =>
                slot.id === delivery.sessionId &&
                slot.date === delivery.date &&
                slot.start === delivery.start &&
                slot.duration === delivery.duration,
            ),
        ),
        "Delivered course sessions cannot be edited or removed.",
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
        !mutation.settings.seasonStart ||
          !mutation.settings.seasonEnd ||
          (validDate(mutation.settings.seasonStart) &&
            validDate(mutation.settings.seasonEnd) &&
            mutation.settings.seasonStart < mutation.settings.seasonEnd),
        "The season must end after it starts.",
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
    case "fiscal-reference": {
      const payment = s.payments.find((item) => item.id === mutation.paymentId);
      requireRule(
        payment && ["Card", "Cash", "Bank transfer"].includes(payment.method),
        "Choose a front-desk payment.",
      );
      payment.fiscalReference = mutation.reference;
      log(
        s,
        "Fiscal document reference recorded",
        mutation.reference,
        payment.reservationId,
      );
      return { message: "Fiscal document reference saved", id: payment.id };
    }
    case "issue-credit": {
      const credit = mutation.credit;
      requireRule(
        !credit.productId ||
          s.products.some((item) => item.id === credit.productId),
        "Lesson product not found.",
      );
      const existing = (s.office.prepaidCredits ??= []);
      if (!existing.some((item) => item.id === credit.id)) {
        existing.push(credit);
        log(s, "Prepaid credit issued", credit.reference);
      }
      return { message: "Prepaid credit issued", id: credit.id };
    }
    case "partner": {
      const partner = mutation.partner;
      requireRule(
        !s.office.partners?.some(
          (item) =>
            item.id !== partner.id &&
            item.name.toLowerCase() === partner.name.toLowerCase(),
        ),
        "This partner name is already in use.",
      );
      upsert((s.office.partners ??= []), partner);
      return { message: "Sales partner saved", id: partner.id };
    }
    case "check-in": {
      const r = booking(s, mutation.code);
      requireRule(
        active(r) &&
          !isAwaitingCheckout(s, r.id) &&
          paymentInfo(s, r).paid >= r.total,
        "Check-in requires an active, paid reservation.",
      );
      const course = s.courses.find((c) => c.published && c.id === r.courseId);
      const slots = r.courseId ? (course?.sessions ?? []) : privateSessions(r);
      const occurrences = slots.filter((slot) => slot.date === mutation.date);
      requireRule(
        occurrences.length > 0,
        "This ticket has no lesson on the selected date.",
      );
      const checkIns = (r.checkIns ??= []);
      let recorded = false;
      for (const slot of occurrences) {
        if (
          checkIns.some(
            (item) =>
              item.sessionId === slot.id &&
              item.date === slot.date &&
              item.start === slot.start,
          )
        )
          continue;
        checkIns.push({
          sessionId: slot.id,
          date: slot.date,
          start: slot.start,
          at: now(),
        });
        recorded = true;
      }
      if (recorded) log(s, "Ticket checked in", r.id, r.id);
      return {
        message: recorded ? "Ticket checked in" : "Ticket already checked in",
        id: r.id,
      };
    }
    case "instructor-payment": {
      const payment = mutation.payment;
      requireRule(
        s.instructors.some((i) => i.id === payment.instructorId),
        "Instructor not found.",
      );
      const entries = (s.office.instructorPayments ??= []);
      if (!entries.some((entry) => entry.id === payment.id)) {
        entries.push(payment);
        log(s, "Instructor payment recorded", payment.reference);
      }
      return { message: "Instructor payment recorded", id: payment.id };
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
      if (invoice.reservationId && !invoice.taxCode) {
        const reservation = booking(s, invoice.reservationId);
        invoice.taxCode = s.customers.find(
          (c) => c.id === reservation.customerId,
        )?.taxCode;
      } else if (invoice.reservationId) booking(s, invoice.reservationId);
      if (invoice.xml) {
        const prior = s.office.invoices.find((item) => item.id === invoice.id);
        const { taxId, legalName, fiscalAddress } = s.settings;
        if (prior?.xmlIssuer) invoice.xmlIssuer = prior.xmlIssuer;
        else if (taxId && legalName && fiscalAddress)
          invoice.xmlIssuer = { taxId, legalName, fiscalAddress };
        requireRule(
          !s.office.invoices.some(
            (entry) =>
              entry.id !== invoice.id &&
              entry.xml?.sequence === invoice.xml?.sequence,
          ),
          "An XML transmission sequence is already in use.",
        );
        invoiceXml(s.settings, invoice);
      }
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
    case "payment-method": {
      const payment = s.payments.find((p) => p.id === mutation.id);
      const entry = s.office.cashEntries?.find(
        (e) => e.id === mutation.id && !e.deletedAt,
      );
      const record = payment ?? entry;
      requireRule(record, "Payment not found.");
      requireRule(
        deskMethods.includes(record.method as DeskMethod),
        "Online and account-credit payments cannot change method.",
      );
      editableBy(s, actor, record);
      if (record.method === mutation.method)
        return { message: "Payment method unchanged", id: record.id };
      // One sale is one correction: the lesson and its extras move together.
      const reservationId = payment?.reservationId ?? entry?.reservationId;
      const saleId = s.reservations.find((r) => r.id === reservationId)?.saleId;
      const together = new Set(
        saleId
          ? s.reservations.filter((r) => r.saleId === saleId).map((r) => r.id)
          : reservationId
            ? [reservationId]
            : [],
      );
      const sale: { method: string; changes?: MethodChange[] }[] = [
        ...s.payments.filter(
          (p) =>
            p === payment ||
            (together.has(p.reservationId) &&
              (saleId ? !!p.saleId : p.at === record.at) &&
              p.method === record.method),
        ),
        ...(s.office.cashEntries ?? []).filter(
          (e) =>
            e === entry ||
            (!e.deletedAt &&
              !!e.reservationId &&
              together.has(e.reservationId) &&
              (!!saleId || e.at === record.at) &&
              e.method === record.method),
        ),
      ];
      const change: MethodChange = {
        at: deskStamp(s),
        operator: actor.name,
        from: record.method,
        to: mutation.method,
      };
      for (const item of sale) {
        item.method = mutation.method;
        (item.changes ??= []).push(change);
      }
      log(
        s,
        "Payment method corrected",
        change.from + " → " + change.to + " · " + actor.name,
        reservationId,
      );
      return { message: "Payment method corrected", id: record.id };
    }
    case "cash-entry": {
      const input = mutation.entry;
      requireRule(
        !s.office.cashEntries?.some((e) => e.id === input.id),
        "This entry was already recorded.",
      );
      const customer = input.customerId
        ? s.customers.find((c) => c.id === input.customerId)
        : undefined;
      requireRule(!input.customerId || customer, "Customer not found.");
      const service = input.serviceId
        ? s.settings.services?.find((item) => item.id === input.serviceId)
        : undefined;
      let cents = input.cents;
      let description = input.description.trim();
      if (input.kind === "Account credit" || input.kind === "Credit return") {
        requireRule(customer, "Choose the customer whose account this is.");
        if (input.kind === "Credit return") {
          requireRule(
            input.cents <= accountCredit(s, customer.id),
            "The return is greater than the customer's available credit.",
          );
          cents = -input.cents;
        }
      } else if (input.kind === "Third-party") {
        requireRule(service, "Choose the service you collected for.");
        description ||= service.name;
        if (input.out) cents = -input.cents;
      } else {
        requireRule(description, "Describe what this cash entry is for.");
        if (input.out) cents = -input.cents;
      }
      const entry: CashEntry = {
        id: input.id,
        kind: input.kind,
        cents,
        method: input.method,
        description,
        customerId: customer?.id,
        serviceId: service?.id,
        provider: service?.provider,
        at: deskStamp(s),
        businessDate: paymentDay(s),
        operator: actor.name,
      };
      (s.office.cashEntries ??= []).push(entry);
      log(
        s,
        input.kind === "Account credit"
          ? "Account credit received"
          : input.kind === "Credit return"
            ? "Account credit returned"
            : input.kind === "Third-party"
              ? "Third-party collection recorded"
              : "Cash entry recorded",
        euro(cents) + " · " + (customer?.name ?? description),
      );
      return { message: "Cash entry recorded", id: entry.id };
    }
    case "delete-cash-entry": {
      const entry = s.office.cashEntries?.find(
        (e) => e.id === mutation.id && !e.deletedAt,
      );
      requireRule(entry, "Cash entry not found.");
      requireRule(
        !entry.reservationId,
        "Extras sold with a booking are corrected on the booking.",
      );
      editableBy(s, actor, entry);
      if (entry.kind === "Account credit" && entry.customerId)
        requireRule(
          accountCredit(s, entry.customerId) - entry.cents >= 0,
          "This credit has already been used for a booking.",
        );
      entry.deletedAt = now();
      entry.deletedBy = actor.name;
      log(s, "Cash entry removed", euro(entry.cents) + " · " + actor.name);
      return { message: "Cash entry removed", id: entry.id };
    }
    case "close-shift": {
      const operator = actor.manager ? mutation.operator : actor.name;
      const day = paymentDay(s);
      requireRule(
        !s.office.shiftCloses?.some((c) => c.id === mutation.id),
        "This shift was already closed.",
      );
      const { expected, since, rows } = shiftSummary(s, operator, day);
      requireRule(
        rows.length > 0 || Object.values(mutation.counted).some(Boolean),
        "There is nothing to close in this shift.",
      );
      const differs = deskMethods.some(
        (m) => mutation.counted[m] !== expected[m],
      );
      requireRule(
        !differs || mutation.note.trim().length >= 3,
        "Explain the difference between the count and the register.",
      );
      (s.office.shiftCloses ??= []).push({
        id: mutation.id,
        operator,
        businessDate: day,
        openedAt: since || undefined,
        closedAt: deskStamp(s),
        closedBy: actor.name,
        expected,
        counted: mutation.counted,
        note: mutation.note.trim(),
      });
      log(
        s,
        differs ? "Shift closed with a difference" : "Shift closed",
        operator,
      );
      return { message: "Shift closed", id: mutation.id };
    }
    case "reset": {
      requireRule(s.demo, "Demonstration mode is disabled.");
      Object.assign(s, seed(true, mutation.scale ?? "standard"));
      return { message: "Demonstration data reset" };
    }
  }
}
