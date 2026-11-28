import { randomUUID } from "node:crypto";
import {
  active,
  bookingContact,
  allocation,
  clock,
  formatDay,
  lessonName,
  paymentInfo,
  type Customer,
  type Reservation,
  type Snapshot,
} from "./model";
import {
  isAwaitingCheckout,
  lessonUTC,
  type Message,
  type Notification,
} from "./office-model";
import { requireRule } from "./rules";

export function canMessage(s: Snapshot, r: Reservation, instructorId: string) {
  return (
    active(r) &&
    !isAwaitingCheckout(s, r.id) &&
    allocation(s, r) === instructorId &&
    s.instructors.some((i) => i.id === instructorId && i.active)
  );
}

export function thread(s: Snapshot, r: Reservation, instructorId: string) {
  requireRule(
    canMessage(s, r, instructorId),
    "This conversation is unavailable.",
  );
  return s.office.messages
    .filter((m) => m.reservationId === r.id && m.instructorId === instructorId)
    .slice(-75)
    .map(({ id, from, text, at }) => ({ id, from, text, at }));
}

export function sendMessage(
  s: Snapshot,
  r: Reservation,
  instructorId: string,
  from: Message["from"],
  text: string,
  id: string,
) {
  requireRule(
    canMessage(s, r, instructorId),
    "This conversation is unavailable.",
  );
  const prior = s.office.messages.find((m) => m.id === id);
  if (prior) {
    requireRule(
      prior.reservationId === r.id &&
        prior.instructorId === instructorId &&
        prior.from === from,
      "Message identifier already used.",
    );
    return thread(s, r, instructorId);
  }
  const now = new Date();
  const recent = s.office.messages.filter(
    (m) =>
      m.reservationId === r.id &&
      m.from === from &&
      now.getTime() - new Date(m.at).getTime() < 60000,
  );
  requireRule(
    recent.length < 12,
    "Please wait a minute before sending another message.",
  );
  s.office.messages.push({
    id,
    reservationId: r.id,
    instructorId,
    from,
    text,
    at: now.toISOString(),
  });
  return thread(s, r, instructorId);
}

function customerFor(s: Snapshot, r: Reservation) {
  return bookingContact(s, r);
}

function queue(
  s: Snapshot,
  r: Reservation,
  c: Pick<Customer, "name" | "email" | "phone" | "language">,
  kind: Notification["kind"],
  id: string,
  dueAt: number,
  fields?: Notification["fields"],
) {
  if (s.office.notifications.some((n) => n.id === id)) return;
  s.office.notifications.push({
    id,
    reservationId: r.id,
    kind,
    fields,
    language: c.language,
    status: "Queued",
    dueAt: new Date(dueAt).toISOString(),
    createdAt: new Date().toISOString(),
    attempt: 0,
  });
}

export function queueBooking(s: Snapshot, r: Reservation, changed = false) {
  if (!active(r) || isAwaitingCheckout(s, r.id)) return;
  const c = customerFor(s, r);
  if (!c) return;
  const stamp = Date.now();
  const kind = changed ? "schedule-updated" : "confirmation";
  const label = changed
    ? randomUUID()
    : "confirmation-" + r.id + "-" + r.status;
  if (!changed && r.status === "Confirmed") {
    for (const n of s.office.notifications) {
      if (n.id === "confirmation-" + r.id + "-Pending" && n.status === "Queued")
        n.status = "Skipped";
    }
  }
  queue(s, r, c, kind, label, stamp);
  if (r.status === "Confirmed") {
    const starts = lessonUTC(r.date, r.start);
    if (starts > stamp) {
      for (const n of s.office.notifications) {
        if (
          n.kind === "reminder" &&
          n.reservationId === r.id &&
          n.status === "Queued"
        )
          n.status = "Skipped";
      }
      const target = Math.max(stamp, starts - 86400000);
      queue(
        s,
        r,
        c,
        "reminder",
        "reminder-" + r.id + "-" + r.date + "-" + r.start + "-" + label,
        target,
      );
    }
  }
  if (!c.phone) requestInfo(s, r, ["phone"], false);
}

export function requestInfo(
  s: Snapshot,
  r: Reservation,
  fields: NonNullable<Notification["fields"]>,
  manual = true,
) {
  requireRule(
    active(r) && !isAwaitingCheckout(s, r.id),
    "This reservation is unavailable.",
  );
  const c = customerFor(s, r);
  requireRule(c, "Customer not found.");
  requireRule(
    !manual ||
      !s.office.notifications.some(
        (n) =>
          n.reservationId === r.id &&
          n.kind === "missing-information" &&
          n.status === "Queued",
      ),
    "An information request is already queued.",
  );
  queue(
    s,
    r,
    c,
    "missing-information",
    manual ? randomUUID() : "missing-" + r.id,
    Date.now(),
    fields,
  );
}

const emailCopy = {
  en: {
    confirmation: "Booking confirmation",
    pending: "Booking received",
    reminder: "Lesson reminder",
    "missing-information": "Update your booking details",
    "schedule-updated": "Lesson schedule updated",
    details: "Open your booking to view details and contact your instructor.",
    phone: "Please add your contact phone number.",
    participants:
      "Please contact the ski school to complete your participant details.",
    meeting: "Meeting point",
    paid: "Payment",
  },
  it: {
    confirmation: "Conferma della prenotazione",
    pending: "Prenotazione ricevuta",
    reminder: "Promemoria della lezione",
    "missing-information": "Aggiorna la tua prenotazione",
    "schedule-updated": "Orario della lezione aggiornato",
    details:
      "Apri la prenotazione per vedere i dettagli e contattare il maestro.",
    phone: "Aggiungi il tuo numero di telefono.",
    participants:
      "Contatta la scuola sci per completare i dati dei partecipanti.",
    meeting: "Punto di ritrovo",
    paid: "Pagamento",
  },
  de: {
    confirmation: "Buchungsbestätigung",
    pending: "Buchung eingegangen",
    reminder: "Erinnerung an deinen Skikurs",
    "missing-information": "Buchungsdaten aktualisieren",
    "schedule-updated": "Unterrichtszeit aktualisiert",
    details: "Öffne deine Buchung für Details und Kontakt zum Skilehrer.",
    phone: "Bitte ergänze deine Telefonnummer.",
    participants:
      "Kontaktiere die Skischule, um die Teilnehmerdaten zu vervollständigen.",
    meeting: "Treffpunkt",
    paid: "Zahlung",
  },
};

export function buildNotification(
  s: Snapshot,
  n: Notification,
  origin: string,
) {
  const r = s.reservations.find((r) => r.id === n.reservationId);
  const c = r && customerFor(s, r);
  if (n.completedAt || !r || !c || !active(r) || isAwaitingCheckout(s, r.id))
    return null;
  if (
    n.kind === "reminder" &&
    (r.status !== "Confirmed" || Date.now() >= lessonUTC(r.date, r.start))
  )
    return null;
  if (
    n.kind === "missing-information" &&
    n.fields?.every((field) => field === "phone" && !!c.phone)
  )
    return null;
  const copy = emailCopy[n.language];
  const subject =
    (n.kind === "confirmation" && r.status === "Pending"
      ? copy.pending
      : copy[n.kind]) +
    " · " +
    r.id;
  const meeting = s.settings.locations.find(
    (l) => l.id === r.locationId,
  )?.meetingPoint;
  const fields = n.fields?.map((field) => copy[field]) ?? [];
  const text = [
    s.settings.name,
    lessonName(s, r) + " · " + r.id,
    formatDay(
      r.date,
      { year: "numeric", month: "long", day: "numeric" },
      n.language,
    ) +
      " · " +
      clock(r.start),
    copy.meeting + " · " + (meeting ?? s.settings.name),
    copy.paid +
      " · " +
      new Intl.NumberFormat(n.language, {
        style: "currency",
        currency: "EUR",
      }).format(paymentInfo(s, r).paid / 100),
    ...fields,
    copy.details,
    origin + "/voucher/" + encodeURIComponent(r.voucher),
  ].join("\n");
  return { to: c.email, subject, text };
}
