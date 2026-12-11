import type { Allocation, OfficeState } from "./office-model";

export const languages = ["en", "it", "de"] as const;
export type Language = (typeof languages)[number];
export const languageNames: Record<Language, string> = {
  en: "English",
  it: "Italian",
  de: "German",
};
/**
 * Languages instructors can teach in. The app itself is translated into the
 * first three only.
 */
export const spokenLanguages = [...languages, "fr", "es", "ru", "pl"] as const;
export type SpokenLanguage = (typeof spokenLanguages)[number];
export const spokenLanguageNames: Record<SpokenLanguage, string> = {
  ...languageNames,
  fr: "French",
  es: "Spanish",
  ru: "Russian",
  pl: "Polish",
};
export const levels = ["Beginner", "Intermediate", "Advanced"] as const;
export type Level = (typeof levels)[number];
export const ageGroups = ["Children", "Teens", "Adults"] as const;
/** Private lessons are products; group lessons are courses. */
export const lessonTypes = ["Private", "Group"] as const;
export type LessonType = (typeof lessonTypes)[number];
export type AgeGroup = (typeof ageGroups)[number];
export const disciplines = ["Ski", "Ski mountaineering", "Snowboard"] as const;
export type Discipline = (typeof disciplines)[number];
export const sexes = ["Female", "Male", "Not specified"] as const;
export type Sex = (typeof sexes)[number];
export type Name = { name: string; firstName?: string; lastName?: string };
export function nameParts(person: Name) {
  if (person.firstName !== undefined || person.lastName !== undefined)
    return {
      firstName: person.firstName ?? "",
      lastName: person.lastName ?? "",
    };
  const parts = person.name.trim().split(/\s+/);
  const lastName = parts.length > 1 ? parts.pop()! : "";
  return { firstName: parts.join(" "), lastName };
}
export function fullName(firstName: string, lastName: string): Name {
  return {
    firstName,
    lastName,
    name: [firstName.trim(), lastName.trim()].filter(Boolean).join(" "),
  };
}
export const sources = [
  "Online storefront",
  "Telephone",
  "Email",
  "Walk-in",
  "Hotel / agency",
  "External platform",
] as const;
export type Source = (typeof sources)[number];
export const statuses = [
  "Pending",
  "Confirmed",
  "Completed",
  "Cancelled",
  "No-show",
] as const;
export type Status = (typeof statuses)[number];
export type PaymentStatus =
  "Unpaid" | "Deposit paid" | "Paid" | "Refunded" | "Partially refunded";
export const qualifications = [
  "Level 1",
  "Level 2",
  "Level 3",
  "Children specialist",
  "Adaptive skiing",
  "Race coach",
];
export type Window = { start: number; end: number };
export type Shift = Window & { weekday: number; breaks: Window[] };
/**
 * Why an instructor's time is blocked. "Absent" is counted against them,
 * "Unavailable" is not; duties and ski-club hours are paid work.
 */
export const blockKinds = [
  "Unavailable",
  "Absent",
  "School duty",
  "Field work",
  "Course duty",
  "Ski club",
  "Office",
] as const;
export type BlockKind = (typeof blockKinds)[number];
export const paidBlockKinds: readonly BlockKind[] = [
  "School duty",
  "Field work",
  "Course duty",
  "Ski club",
];
export type Block = Window & {
  id: string;
  date: string;
  reason: string;
  kind?: BlockKind;
  /** Hourly rate in cents when paid work was booked. */
  rate?: number;
};
export const isPaidBlock = (block: Pick<Block, "kind">) =>
  !!block.kind && paidBlockKinds.includes(block.kind);
export const memberships = ["Member", "Associate", "External"] as const;
export type Membership = (typeof memberships)[number];
export const symbolIcons = [
  "Star",
  "Child",
  "Award",
  "Mountain",
  "Heart",
  "Shield",
  "Snowflake",
  "Flag",
  "Adaptive skiing",
  "Skier",
  "First aid",
  "Medal",
  "Teacher",
  "Photo",
  "Night",
  "Letters",
] as const;
export type SymbolIcon = (typeof symbolIcons)[number];
export const symbolColors = [
  "blue",
  "green",
  "amber",
  "red",
  "violet",
] as const;
/** A mark the school invents to describe its instructors. */
export type InstructorSymbol = {
  id: string;
  name: string;
  icon: SymbolIcon;
  color: (typeof symbolColors)[number];
  /** One or two characters shown instead of an icon, for "Letters". */
  letters?: string;
};
export type Instructor = Name & {
  id: string;
  taxCode?: string;
  email: string;
  phone: string;
  color: number;
  active: boolean;
  disciplines: Discipline[];
  languages: SpokenLanguage[];
  qualifications: string[];
  ageGroups: AgeGroup[];
  levels: Level[];
  locations: string[];
  specializations: string;
  preferredLessonIds?: string[];
  /** Missing means both. */
  lessonTypes?: LessonType[];
  hourlyRate?: number;
  /** School members get priority over associates and external instructors. */
  membership?: Membership;
  /** Ids of the school symbols shown next to this instructor. */
  symbols?: string[];
  shifts: Shift[];
  blocks: Block[];
};
export type Person = Name & {
  id?: string;
  /** Keeps ages right from one season to the next. */
  birthYear?: number;
  sex?: Sex;
  skillCode?: string;
  age: number;
  level: Level;
  language: Language;
};
/** Residence of a paying customer, for the takings register. */
export type PostalAddress = {
  street: string;
  zip: string;
  city: string;
  country: string;
};
export type Customer = Name & {
  id: string;
  taxCode?: string;
  /** Lives outside Italy, so has no codice fiscale. */
  nonResident?: boolean;
  address?: PostalAddress;
  /** Where the guest is staying, for reaching them during the week. */
  hotel?: string;
  nationality?: string;
  /** Privacy consent recorded at the desk, and the marketing opt-in. */
  consent?: { privacyAt?: string; marketing?: boolean };
  email: string;
  phone: string;
  language: Language;
  family: Person[];
  skillCode?: string;
  notes: string;
};
export type Location = { id: string; name: string; meetingPoint: string };
export type ChannelRates = {
  onlineRate?: number;
  partnerRate?: number;
  promotion?: { start: string; end: string; percent: number };
};
export type Product = ChannelRates & {
  id: string;
  name: string;
  discipline: Discipline;
  imageUrl?: string;
  minAge?: number;
  maxAge?: number;
  durations: number[];
  packageDays?: number;
  base: number;
  additional: number;
  earliest: number;
  latest: number;
  qualification: string;
  maxParticipants: number;
};
export type Session = {
  id: string;
  date: string;
  start: number;
  duration: number;
};
export type Course = ChannelRates & {
  id: string;
  name: string;
  discipline: Discipline;
  imageUrl?: string;
  locationId: string;
  sessions: Session[];
  min: number;
  max: number;
  minAge: number;
  maxAge: number;
  level: Level;
  language: Language;
  instructorId: string | null;
  qualification: string;
  price: number;
  published: boolean;
};
export type Reservation = {
  id: string;
  voucher: string;
  customerId: string;
  contact?: Pick<Customer, "name" | "email" | "phone" | "language">;
  smsOptIn?: boolean;
  salesPartner?: { id: string; commissionPercent: number };
  /** The guest asked for this instructor by name. */
  requested?: boolean;
  /** Bookings paid together in one desk sale. */
  saleId?: string;
  /** Price reduction given at the desk, with the reason staff recorded. */
  discount?: { cents: number; reason: string; listPrice: number };
  /** Add-on services sold with the lesson and collected for third parties. */
  extras?: BookingExtra[];
  prepaid?: { id: string; cents: number; units: number; releasedAt?: string };
  productId: string | null;
  packageDays?: number;
  courseId: string | null;
  discipline: Discipline;
  date: string;
  start: number;
  duration: number;
  locationId: string;
  participants: Person[];
  absences?: { sessionId: string; participantId: string }[];
  checkIns?: { sessionId: string; date: string; start: number; at: string }[];
  source: Source;
  status: Status;
  instructorId: string | null;
  preferredInstructorId: string | null;
  requiredLanguage: SpokenLanguage | null;
  total: number;
  notes: string;
  createdAt: string;
};
export type Payment = {
  id: string;
  reservationId: string;
  cents: number;
  kind: "Deposit" | "Payment" | "Refund";
  method:
    | "Simulated card"
    | "Card"
    | "Cash"
    | "Bank transfer"
    | "Stripe Connect"
    | "Account credit";
  allocation?: Allocation;
  at: string;
  businessDate: string;
  fiscalReference?: string;
  /** Staff member who recorded it; online payments are recorded as "Online". */
  operator?: string;
  /** Corrections to the payment method, oldest first. */
  changes?: MethodChange[];
  saleId?: string;
};
export type DeskMethod = "Cash" | "Card" | "Bank transfer";
export const deskMethods: DeskMethod[] = ["Cash", "Card", "Bank transfer"];
export type MethodChange = {
  at: string;
  operator: string;
  from: string;
  to: string;
};
export type ServiceCategory = "Rental" | "Transport" | "Kindergarten" | "Other";
export const serviceCategories: ServiceCategory[] = [
  "Rental",
  "Transport",
  "Kindergarten",
  "Other",
];
/** A service the school sells on behalf of a third party (rental, shuttle…). */
export type AddOnService = {
  id: string;
  name: string;
  category: ServiceCategory;
  price: number;
  provider: string;
  active: boolean;
};
export type BookingExtra = {
  serviceId: string;
  name: string;
  category: ServiceCategory;
  provider: string;
  cents: number;
  quantity: number;
};
/**
 * A cash movement outside lesson sales: a manual entry, money held on a
 * customer's account (and its return), or a third-party collection.
 */
export type CashEntry = {
  id: string;
  kind: "Cash entry" | "Account credit" | "Credit return" | "Third-party";
  /** Positive when money comes in, negative when it goes out. */
  cents: number;
  method: DeskMethod;
  description: string;
  customerId?: string;
  reservationId?: string;
  serviceId?: string;
  provider?: string;
  at: string;
  businessDate: string;
  operator: string;
  changes?: MethodChange[];
  deletedAt?: string;
  deletedBy?: string;
};
/** A receptionist's end-of-shift count of their drawer. */
export type ShiftClose = {
  id: string;
  operator: string;
  businessDate: string;
  openedAt?: string;
  closedAt: string;
  closedBy: string;
  expected: Record<DeskMethod, number>;
  counted: Record<DeskMethod, number>;
  note: string;
};
export type Activity = {
  id: string;
  reservationId?: string;
  title: string;
  detail: string;
  at: string;
};
export type Settings = {
  name: string;
  logoUrl: string;
  color: string;
  email: string;
  phone: string;
  locations: Location[];
  open: number;
  close: number;
  languages: Language[];
  deposit: number;
  onlineFeeCents?: number;
  legalName?: string;
  taxId?: string;
  fiscalAddress?: import("./office-model").FiscalAddress;
  weekendMarkup: number;
  cancellation: string;
  confirmation: "Confirm automatically" | "Review online bookings";
  storefrontTitle: string;
  storefrontCopy: string;
  publicEnabled: boolean;
  autoAssign?: boolean;
  /** List deactivated instructors on the Instructors page too. */
  showInactiveInstructors?: boolean;
  /** On unless a school turns it off. */
  requireTaxCode?: boolean;
  skillCodes?: string[];
  /** Customer details the desk must fill in before selling. */
  requiredFields?: ("phone" | "address")[];
  requirePrivacy?: boolean;
  /** Minutes an instructor needs to get between two meeting areas. */
  symbols?: InstructorSymbol[];
  travelMinutes?: number;
  /** Ranking points added for each absence. */
  absencePenaltyHours?: number;
  /** Services sold on behalf of third parties (rental, transport…). */
  services?: AddOnService[];
  /** First and last lesson day of the winter season (YYYY-MM-DD). */
  seasonStart?: string;
  seasonEnd?: string;
  /** How many days staff can page back from today in the planner. */
  planningLookbackDays?: number;
  demoDate: string;
  roles: { name: string; role: "Owner" | "Scheduler" | "Finance" }[];
};
export type Snapshot = {
  tenantId: string;
  office: OfficeState;
  settings: Settings;
  instructors: Instructor[];
  customers: Customer[];
  products: Product[];
  courses: Course[];
  reservations: Reservation[];
  payments: Payment[];
  activity: Activity[];
  nextNumber: number;
  demo: boolean;
};
export type BookingInput = {
  productId?: string;
  courseId?: string;
  date: string;
  start: number;
  duration: number;
  locationId: string;
  participants: Person[];
  customer: Name & {
    id?: string;
    taxCode?: string;
    nonResident?: boolean;
    address?: PostalAddress;
    hotel?: string;
    nationality?: string;
    privacy?: boolean;
    marketing?: boolean;
    email: string;
    phone: string;
    language: Language;
  };
  source: Source;
  instructorId?: string | null;
  preferredInstructorId?: string | null;
  requiredLanguage?: SpokenLanguage | null;
  notes?: string;
  smsOptIn?: boolean;
  partnerId?: string;
  prepaidCode?: string;
  requested?: boolean;
  /** Desk-only: price reduction and the reason for it. */
  discount?: { cents: number; reason: string };
  /** Desk-only: add-on services sold with the lesson. */
  extras?: { serviceId: string; quantity: number }[];
  checkout?: "Full";
  deskPaymentMethod?: "Card" | "Cash" | "Bank transfer" | "Account credit";
  simulateFailure?: boolean;
};
export type PublicSchool = {
  settings: Omit<Settings, "roles" | "legalName" | "taxId" | "fiscalAddress">;
  products: Product[];
  courses: (Course & { seats: number })[];
  instructors: Pick<
    Instructor,
    | "id"
    | "name"
    | "disciplines"
    | "languages"
    | "locations"
    | "specializations"
    | "color"
  >[];
  demo: boolean;
  checkoutMode?: "stripe" | "simulation" | "closed";
};
export type Voucher = {
  id: string;
  token: string;
  customer: string;
  reservation: Reservation;
  meetingPoint: string;
  location: string;
  paymentStatus: PaymentStatus;
  paid: number;
  onlineFee?: number;
  grossPaid?: number;
  receiptAvailable?: boolean;
  sessions: Session[];
};
/** One change from a reviewed auto-assign plan. */
export type Assignment = {
  id: string;
  kind: "private" | "course";
  /** Who had the lesson when the plan was made. */
  from: string | null;
  instructorId: string;
  /** Set when the guest agreed to another time. */
  date?: string;
  start?: number;
};
export type Mutation =
  | { type: "booking"; input: BookingInput }
  | {
      type: "schedule";
      id: string;
      date: string;
      start: number;
      duration: number;
      instructorId: string | null;
    }
  | { type: "assign"; items: Assignment[] }
  | { type: "status"; id: string; status: Status }
  | { type: "notes"; id: string; notes: string }
  | { type: "participants"; id: string; people: Person[] }
  | { type: "move"; id: string; courseId: string; participantIndex?: number }
  | {
      type: "payment";
      id: string;
      cents: number;
      kind: Payment["kind"];
      method: Payment["method"];
    }
  | { type: "instructor"; instructor: Instructor }
  | { type: "absence"; instructorId: string; block: Block }
  | { type: "remove-absence"; instructorId: string; id: string }
  | {
      type: "bulk-block";
      instructorId: string;
      kind: BlockKind;
      reason: string;
      from: string;
      to: string;
      weekdays: number[];
      start: number;
      end: number;
    }
  | { type: "remove-blocks"; instructorId: string; ids: string[] }
  | {
      type: "move-block";
      instructorId: string;
      id: string;
      toInstructorId: string;
      date: string;
      start: number;
      end: number;
    }
  | { type: "customer"; customer: Customer }
  | { type: "course"; course: Course }
  | { type: "product"; product: Product }
  | { type: "settings"; settings: Settings }
  | { type: "fiscal-reference"; paymentId: string; reference: string }
  | { type: "issue-credit"; credit: import("./office-model").PrepaidCredit }
  | { type: "partner"; partner: import("./office-model").SalesPartner }
  | { type: "check-in"; code: string; date: string }
  | { type: "acknowledge-instructor-absence"; id: string }
  | {
      type: "replace-absent-instructor";
      reportId: string;
      lessonId: string;
      kind: "private" | "course";
      instructorId: string;
    }
  | {
      type: "instructor-payment";
      payment: import("./office-model").InstructorPayment;
    }
  | { type: "invoice"; invoice: import("./office-model").FiscalInvoice }
  | { type: "request-info"; id: string; fields: ("phone" | "participants")[] }
  | { type: "payment-method"; id: string; method: DeskMethod }
  | { type: "sale"; items: BookingInput[] }
  | {
      type: "cash-entry";
      entry: {
        id: string;
        kind: CashEntry["kind"];
        cents: number;
        out?: boolean;
        method: DeskMethod;
        description: string;
        customerId?: string;
        serviceId?: string;
      };
    }
  | { type: "delete-cash-entry"; id: string }
  | {
      type: "close-shift";
      id: string;
      operator: string;
      counted: Record<DeskMethod, number>;
      note: string;
    }
  | { type: "reset"; scale?: "standard" | "stress" };

export function participantId(
  r: Pick<Reservation, "id" | "participants">,
  index: number,
) {
  return r.participants[index]?.id ?? r.id + ":" + index;
}
export function privateSessions(
  r: Pick<Reservation, "id" | "date" | "start" | "duration" | "packageDays">,
): Session[] {
  return Array.from({ length: r.packageDays ?? 1 }, (_, index) => ({
    id: index ? r.id + ":day:" + (index + 1) : r.id,
    date: index ? shiftDate(r.date, index) : r.date,
    start: r.start,
    duration: r.duration,
  }));
}

export function shiftDate(day: string, offset: number) {
  const value = new Date(day + "T12:00:00Z");
  value.setUTCDate(value.getUTCDate() + offset);
  return value.toISOString().slice(0, 10);
}
export const DEFAULT_LOOKBACK_DAYS = 21;
/** The winter season containing `today`: 1 December to 31 March by default. */
export function defaultSeason(today: string) {
  const year = Number(today.slice(0, 4));
  const startYear = Number(today.slice(5, 7)) >= 7 ? year : year - 1;
  return { start: startYear + "-12-01", end: startYear + 1 + "-03-31" };
}
export function season(
  settings: Pick<Settings, "seasonStart" | "seasonEnd">,
  today: string,
) {
  const fallback = defaultSeason(today);
  return {
    start: settings.seasonStart || fallback.start,
    end: settings.seasonEnd || fallback.end,
  };
}
/**
 * Dates staff may open in day-to-day planning: the season, but never more
 * than a few weeks behind today, so a stray click cannot wander far back.
 */
export function planningRange(
  settings: Pick<
    Settings,
    "seasonStart" | "seasonEnd" | "planningLookbackDays"
  >,
  today: string,
) {
  const { start, end } = season(settings, today);
  const lookback = shiftDate(
    today,
    -(settings.planningLookbackDays ?? DEFAULT_LOOKBACK_DAYS),
  );
  const min = today < start ? today : lookback > start ? lookback : start;
  return {
    min,
    max: end > today ? end : today,
    seasonStart: start,
    seasonEnd: end,
  };
}
export function clampDate(day: string, range: { min: string; max: string }) {
  return day < range.min ? range.min : day > range.max ? range.max : day;
}
export function inSeason(
  settings: Pick<Settings, "seasonStart" | "seasonEnd">,
  today: string,
  day: string,
) {
  const { start, end } = season(settings, today);
  return day >= start && day <= end;
}
export function weekday(day: string) {
  return new Date(day + "T12:00:00Z").getUTCDay();
}
export function clock(minutes: number) {
  return (
    String(Math.floor(minutes / 60)).padStart(2, "0") +
    ":" +
    String(minutes % 60).padStart(2, "0")
  );
}
export function minutes(value: string) {
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
}
export function euro(cents: number, locale: Language = "en") {
  return new Intl.NumberFormat(locale === "en" ? "en-IE" : locale, {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
}
export function formatDay(
  day: string,
  options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" },
  locale: Language = "en",
) {
  return new Intl.DateTimeFormat(locale === "en" ? "en-GB" : locale, {
    ...options,
    timeZone: "Europe/Rome",
  }).format(new Date(day + "T12:00:00Z"));
}
export function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();
}
export function romeDate() {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Rome",
    dateStyle: "short",
  }).format(new Date());
}
export function active(r: Reservation) {
  return r.status !== "Cancelled" && r.status !== "No-show";
}
/** Money a customer left with the school that has not been used yet. */
export function accountCredit(state: Snapshot, customerId: string) {
  const held = (state.office?.cashEntries ?? [])
    .filter(
      (e) =>
        e.customerId === customerId &&
        !e.deletedAt &&
        (e.kind === "Account credit" || e.kind === "Credit return"),
    )
    .reduce((sum, e) => sum + e.cents, 0);
  const bookings = new Set(
    state.reservations
      .filter((r) => r.customerId === customerId)
      .map((r) => r.id),
  );
  const used = state.payments
    .filter(
      (p) => p.method === "Account credit" && bookings.has(p.reservationId),
    )
    .reduce((sum, p) => sum + p.cents, 0);
  return held - used;
}
export function paymentInfo(state: Snapshot, r: Reservation) {
  const entries = state.payments.filter((p) => p.reservationId === r.id);
  const grossPaid = entries.reduce(
    (sum, p) => sum + (p.allocation?.gross ?? p.cents),
    0,
  );
  const onlineFee = entries.reduce(
    (sum, p) => sum + (p.allocation?.fee ?? 0),
    0,
  );
  const prepaid = r.prepaid && !r.prepaid.releasedAt ? r.prepaid.cents : 0;
  const paid = Math.max(0, grossPaid - onlineFee + prepaid);
  const refund = entries.some((p) => p.kind === "Refund");
  const status: PaymentStatus =
    paid >= r.total
      ? "Paid"
      : refund
        ? paid === 0
          ? "Refunded"
          : "Partially refunded"
        : paid === 0
          ? "Unpaid"
          : "Deposit paid";
  return {
    paid,
    grossPaid,
    prepaid,
    onlineFee,
    due: Math.max(0, r.total - paid),
    status,
    entries,
  };
}
export function bookingContact(state: Snapshot, r: Reservation) {
  return r.contact ?? state.customers.find((c) => c.id === r.customerId);
}
export function allocation(state: Snapshot, r: Reservation) {
  return r.courseId
    ? (state.courses.find((c) => c.id === r.courseId)?.instructorId ?? null)
    : r.instructorId;
}
export function lessonName(state: Snapshot, r: Reservation) {
  return (
    state.products.find((p) => p.id === r.productId)?.name ??
    state.courses.find((c) => c.id === r.courseId)?.name ??
    r.discipline
  );
}
export function paymentDay(state: Snapshot) {
  return state.demo ? state.settings.demoDate : romeDate();
}
/**
 * Timestamp for desk records. The demo runs on a fixed day, so its records
 * are stamped on that day at the current time, but never before the day's
 * latest record: the seeded register would otherwise sort after new entries
 * whenever the demo is used early in the morning.
 */
export function deskStamp(state: Snapshot) {
  const real = new Date().toISOString();
  if (!state.demo) return real;
  const day = state.settings.demoDate;
  const stamp = day + real.slice(10);
  const latest = [
    ...state.payments.map((p) => p.at),
    ...(state.office?.cashEntries ?? []).map((e) => e.at),
    ...(state.office?.shiftCloses ?? []).map((c) => c.closedAt),
  ]
    .filter((at) => at.startsWith(day))
    .reduce((a, b) => (!a || Date.parse(b) > Date.parse(a) ? b : a), "");
  return latest && Date.parse(latest) >= Date.parse(stamp)
    ? new Date(Date.parse(latest) + 1000).toISOString()
    : stamp;
}
