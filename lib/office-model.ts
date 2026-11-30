import { active, allocation } from "./model";
import type { Language, Reservation, Snapshot } from "./model";

export const DEFAULT_ONLINE_FEE = 150;
export const SCHOOL_TENANT = "scuola-seceda";
export type Role = "owner" | "scheduler" | "finance" | "instructor";
export type Identity = {
  id: string;
  role: Role;
  tenant: string;
  instructorId?: string;
  name?: string;
};

export type Allocation = {
  gross: number;
  fee: number;
  school: number;
  provider: "Simulation" | "Stripe" | "Desk";
};

export type CheckoutHold = {
  key: string;
  fingerprint: string;
  reservationId: string;
  email: string;
  createdAt: string;
  expiresAt: number;
  status: "starting" | "open" | "paid" | "expired";
  amount: Allocation;
  account: string;
  sessionId?: string;
  paymentIntent?: string;
};

export type Payout = {
  id: string;
  amount: number;
  currency: string;
  status: string;
  arrival: string;
  observedAt: number;
};

export type FiscalAddress = {
  street: string;
  zip: string;
  city: string;
  province: string;
};

export type FiscalInvoice = {
  id: string;
  number: string;
  date: string;
  customer: string;
  taxCode?: string;
  total: number;
  tax: number;
  reservationId: string;
  sdi: string;
  status: "Draft" | "Sent" | "Accepted" | "Rejected";
  documentUrl: string;
  xmlIssuer?: {
    taxId: string;
    legalName: string;
    fiscalAddress: FiscalAddress;
  };
  xml?: {
    recipientAddress: FiscalAddress;
    vatId?: string;
    recipientCode: string;
    description: string;
    rate: number;
    nature?: string;
    sequence: string;
  };
};

export type Notification = {
  id: string;
  reservationId: string;
  kind:
    "confirmation" | "reminder" | "missing-information" | "schedule-updated";
  status: "Queued" | "Sending" | "Sent" | "Simulated" | "Skipped" | "Failed";
  dueAt: string;
  createdAt: string;
  attempt: number;
  leaseUntil?: number;
  retryAt?: string;
  deliveryId?: string;
  completedAt?: string;
  fields?: ("phone" | "participants")[];
  language: Language;
};

export type Message = {
  id: string;
  reservationId: string;
  instructorId: string;
  from: "student" | "instructor";
  text: string;
  at: string;
};

export const MEETUP_EXPIRY_MS = 90_000;
export type MeetupSide = "instructor" | "student";
export type MeetupLocation = {
  reservationId: string;
  instructorId: string;
  side: MeetupSide;
  shareId: string;
  lat: number;
  lng: number;
  accuracy: number;
  updatedAt: number;
};

export type Delivery = {
  sessionId: string;
  instructorId: string;
  date: string;
  start: number;
  duration: number;
  rate: number;
  recordedAt: string;
};

export type InstructorPayment = {
  id: string;
  instructorId: string;
  date: string;
  cents: number;
  kind: "Advance" | "Settlement";
  reference: string;
};

export type SmsBroadcast = {
  id: string;
  date: string;
  locationId: string;
  at: string;
  count: number;
  sent?: number;
  failed?: number;
};

export type SalesPartner = {
  id: string;
  name: string;
  active: boolean;
  commissionPercent: number;
};

export type PrepaidCredit = {
  id: string;
  customer: string;
  date: string;
  issuedCents: number;
  paymentMethod: "Card" | "Cash" | "Bank transfer";
  reference: string;
  productId?: string;
  units?: number;
  /** When and by whom the sale was recorded, for the takings register. */
  at?: string;
  operator?: string;
};

export type InstructorAbsenceReport = {
  id: string;
  instructorId: string;
  date: string;
  start: number;
  end: number;
  createdAt: string;
  acknowledgedAt?: string;
};

export type OfficeState = {
  instructorAbsenceReports?: InstructorAbsenceReport[];
  prepaidCredits?: PrepaidCredit[];
  cashEntries?: import("./model").CashEntry[];
  shiftCloses?: import("./model").ShiftClose[];
  partners?: SalesPartner[];
  smsBroadcasts?: SmsBroadcast[];
  deliveries?: Delivery[];
  instructorPayments?: InstructorPayment[];
  checkouts: CheckoutHold[];
  invoices: FiscalInvoice[];
  payouts: Payout[];
  notifications: Notification[];
  messages: Message[];
  meetupLocations: MeetupLocation[];
};

export const emptyOffice = (): OfficeState => ({
  checkouts: [],
  invoices: [],
  payouts: [],
  notifications: [],
  messages: [],
  meetupLocations: [],
});

export function pruneMeetupLocations(s: Snapshot, now = Date.now()) {
  s.office.meetupLocations = (s.office.meetupLocations ?? []).filter(
    (point) => {
      if (now - point.updatedAt >= MEETUP_EXPIRY_MS) return false;
      const booking = s.reservations.find((r) => r.id === point.reservationId);
      return (
        booking &&
        active(booking) &&
        booking.status !== "Completed" &&
        allocation(s, booking) === point.instructorId
      );
    },
  );
}

export function upgradeSnapshot(s: Snapshot) {
  s.office ??= emptyOffice();
  pruneMeetupLocations(s);
  s.settings.onlineFeeCents ??= DEFAULT_ONLINE_FEE;
  return s;
}

export function bookingAmounts(
  s: Pick<Snapshot, "settings">,
  r: Pick<Reservation, "source" | "total">,
  provider: Allocation["provider"],
): Allocation {
  const fee =
    r.source === "Online storefront"
      ? (s.settings.onlineFeeCents ?? DEFAULT_ONLINE_FEE)
      : 0;
  return { gross: r.total + fee, fee, school: r.total, provider };
}

export function isAwaitingCheckout(s: Snapshot, id: string) {
  return (
    s.office?.checkouts.some(
      (h) =>
        h.reservationId === id &&
        (h.status === "starting" || h.status === "open"),
    ) ?? false
  );
}

export function lessonUTC(date: string, minute: number) {
  // A daytime Alpine lesson is unambiguous during the overnight DST transition.
  const utcWall = new Date(date + "T00:00:00Z").getTime() + minute * 60000;
  const format = new Intl.DateTimeFormat("en", {
    timeZone: "Europe/Rome",
    timeZoneName: "longOffset",
  });
  const zone =
    format
      .formatToParts(new Date(utcWall))
      .find((part) => part.type === "timeZoneName")?.value ?? "";
  const offset = /GMT([+-])(\d{2}):(\d{2})/.exec(zone);
  const shift = offset
    ? (Number(offset[2]) * 60 + Number(offset[3])) *
      (offset[1] === "+" ? 1 : -1)
    : 0;
  return utcWall - shift * 60000;
}
