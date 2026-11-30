/**
 * Takings register (registro cronologico incassi): every amount the school
 * took or returned, in time order, with who recorded it and how it was paid.
 * School lesson sales and money collected for third parties (rental,
 * transport, kindergarten) are kept apart, as Italian ski schools require.
 */
import {
  allocation,
  type DeskMethod,
  type Discipline,
  type MethodChange,
  type Snapshot,
} from "./model";

export type TakingsType =
  | "Private"
  | "Group"
  | "Refund"
  | "Gift voucher"
  | "Cash entry"
  | "Account credit"
  | "Credit return"
  | "Third-party";
export const takingsTypes: TakingsType[] = [
  "Private",
  "Group",
  "Refund",
  "Gift voucher",
  "Account credit",
  "Credit return",
  "Cash entry",
  "Third-party",
];
export type TakingsMethod =
  | "Cash"
  | "Card"
  | "Bank transfer"
  | "Online"
  | "Account credit";
export type TakingsChannel = "Desk" | "Online" | "Partner";
export type TakingsAccount = "School" | "Third-party";

export type TakingsRow = {
  id: string;
  /** Where the record lives, for corrections. */
  source: "payment" | "entry" | "gift";
  date: string;
  /** ISO timestamp it was recorded. */
  at: string;
  /** Rome wall-clock time it was recorded, "HH:MM". */
  time: string;
  type: TakingsType;
  method: TakingsMethod;
  account: TakingsAccount;
  /** What the customer paid (negative when money went back), in cents. */
  cents: number;
  /** Price reduction on the sale, in cents. */
  discount: number;
  note: string;
  customer: string;
  customerId?: string;
  taxCode: string;
  street: string;
  town: string;
  reservationId?: string;
  discipline?: Discipline;
  /** Instructor for private lessons, course for groups, provider for extras. */
  lesson: string;
  operator: string;
  channel: TakingsChannel;
  partnerId?: string;
  partner?: string;
  reference: string;
  changes: MethodChange[];
};

export type TakingsFilter = {
  from: string;
  to: string;
  type?: TakingsType | "";
  method?: TakingsMethod | "";
  account?: TakingsAccount | "";
  operator?: string;
  /** "", "Desk", "Online", "Partner", "exclude-partners" or a partner id. */
  channel?: string;
  discipline?: string;
  search?: string;
};

const methodOf = (method: string): TakingsMethod =>
  method === "Cash" ||
  method === "Card" ||
  method === "Bank transfer" ||
  method === "Account credit"
    ? method
    : "Online";

const romeTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Rome",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const clockOf = (at: string) => (at ? romeTime.format(new Date(at)) : "");

/** All register rows between two business days (inclusive), oldest first. */
export function takingsRows(s: Snapshot, from: string, to: string) {
  const reservations = new Map(s.reservations.map((r) => [r.id, r]));
  const customers = new Map(s.customers.map((c) => [c.id, c]));
  const customersByName = new Map(s.customers.map((c) => [c.name, c]));
  const instructors = new Map(s.instructors.map((i) => [i.id, i.name]));
  const courses = new Map(s.courses.map((c) => [c.id, c.name]));
  const partners = new Map(
    (s.office.partners ?? []).map((p) => [p.id, p.name]),
  );
  const person = (id?: string, name?: string) => {
    const c = id
      ? customers.get(id)
      : name
        ? customersByName.get(name)
        : undefined;
    return {
      customer: c?.name ?? name ?? "",
      customerId: c?.id,
      taxCode: c?.taxCode ?? "",
      street: c?.address?.street ?? "",
      town: c?.address
        ? [c.address.zip, c.address.city, c.address.country]
            .filter(Boolean)
            .join(" ")
        : "",
    };
  };
  const rows: TakingsRow[] = [];
  for (const p of s.payments) {
    if (p.businessDate < from || p.businessDate > to) continue;
    const r = reservations.get(p.reservationId);
    const online =
      p.method === "Stripe Connect" || p.method === "Simulated card";
    const partnerId = r?.salesPartner?.id;
    const instructor = r ? allocation(s, r) : null;
    const sale = p.kind !== "Refund";
    rows.push({
      id: p.id,
      source: "payment",
      date: p.businessDate,
      at: p.at,
      time: clockOf(p.at),
      type: !sale ? "Refund" : r?.courseId ? "Group" : "Private",
      method: methodOf(p.method),
      account: "School",
      cents: p.allocation?.gross ?? p.cents,
      discount: sale ? (r?.discount?.cents ?? 0) : 0,
      note: sale ? (r?.discount?.reason ?? "") : "",
      ...person(r?.customerId),
      customer: (r && customers.get(r.customerId)?.name) || "Guest",
      reservationId: r?.id ?? p.reservationId,
      discipline: r?.discipline,
      lesson: r?.courseId
        ? (courses.get(r.courseId) ?? "")
        : instructor
          ? (instructors.get(instructor) ?? "")
          : "",
      operator: p.operator || (online ? "Online" : ""),
      channel: partnerId ? "Partner" : online ? "Online" : "Desk",
      partnerId,
      partner: partnerId ? partners.get(partnerId) : undefined,
      reference: p.fiscalReference ?? "",
      changes: p.changes ?? [],
    });
  }
  for (const e of s.office.cashEntries ?? []) {
    if (e.deletedAt || e.businessDate < from || e.businessDate > to) continue;
    const r = e.reservationId ? reservations.get(e.reservationId) : undefined;
    rows.push({
      id: e.id,
      source: "entry",
      date: e.businessDate,
      at: e.at,
      time: clockOf(e.at),
      type: e.kind,
      method: e.method,
      account: e.kind === "Third-party" ? "Third-party" : "School",
      cents: e.cents,
      discount: 0,
      note: e.description,
      ...person(e.customerId ?? r?.customerId),
      reservationId: e.reservationId,
      discipline: r?.discipline,
      lesson: e.provider ?? "",
      operator: e.operator,
      channel: "Desk",
      reference: "",
      changes: e.changes ?? [],
    });
  }
  for (const credit of s.office.prepaidCredits ?? []) {
    if (credit.date < from || credit.date > to) continue;
    rows.push({
      id: credit.id,
      source: "gift",
      date: credit.date,
      at: credit.at ?? "",
      time: clockOf(credit.at ?? ""),
      type: "Gift voucher",
      method: methodOf(credit.paymentMethod),
      account: "School",
      cents: credit.issuedCents,
      discount: 0,
      note: "",
      ...person(undefined, credit.customer),
      lesson: "",
      operator: credit.operator ?? "",
      channel: "Desk",
      reference: credit.reference,
      changes: [],
    });
  }
  return rows.sort(
    (a, b) =>
      (a.date + a.at).localeCompare(b.date + b.at) || a.id.localeCompare(b.id),
  );
}

export function filterTakings(rows: TakingsRow[], f: TakingsFilter) {
  const query = f.search?.trim().toLowerCase() ?? "";
  return rows.filter(
    (row) =>
      (!f.type || row.type === f.type) &&
      (!f.method || row.method === f.method) &&
      (!f.account || row.account === f.account) &&
      (!f.operator || row.operator === f.operator) &&
      (!f.discipline || row.discipline === f.discipline) &&
      (!f.channel ||
        (f.channel === "exclude-partners"
          ? row.channel !== "Partner"
          : ["Desk", "Online", "Partner"].includes(f.channel)
            ? row.channel === f.channel
            : row.partnerId === f.channel)) &&
      (!query ||
        [
          row.customer,
          row.taxCode,
          row.reservationId,
          row.reference,
          row.id,
          row.lesson,
          row.note,
        ]
          .join(" ")
          .toLowerCase()
          .includes(query)),
  );
}

export type TakingsSort = "time" | "amount" | "customer";
export function sortTakings(
  rows: TakingsRow[],
  by: TakingsSort,
  descending: boolean,
) {
  const order = (a: TakingsRow, b: TakingsRow) =>
    by === "amount"
      ? a.cents - b.cents
      : by === "customer"
        ? a.customer.localeCompare(b.customer)
        : (a.date + a.at).localeCompare(b.date + b.at);
  return rows.toSorted((a, b) => (descending ? order(b, a) : order(a, b)));
}

/** Methods that put money in the drawer or the bank. */
export const takingsMethods: TakingsMethod[] = [
  "Cash",
  "Card",
  "Bank transfer",
  "Online",
];

/**
 * Totals per payment method plus refunds and the grand total. Sales paid from
 * a customer's account credit are shown apart: that money came in earlier.
 */
export function takingsTotals(rows: TakingsRow[]) {
  const byMethod = new Map<TakingsMethod, number>(
    takingsMethods.map((m) => [m, 0]),
  );
  let refunds = 0;
  let total = 0;
  let school = 0;
  let thirdParty = 0;
  let fromCredit = 0;
  let discounts = 0;
  for (const row of rows) {
    discounts += row.discount;
    if (row.method === "Account credit") {
      fromCredit += row.cents;
      continue;
    }
    byMethod.set(row.method, (byMethod.get(row.method) ?? 0) + row.cents);
    if (row.cents < 0) refunds += row.cents;
    total += row.cents;
    if (row.account === "School") school += row.cents;
    else thirdParty += row.cents;
  }
  return {
    byMethod,
    refunds,
    total,
    school,
    thirdParty,
    fromCredit,
    discounts,
    count: rows.length,
  };
}

/**
 * What a staff member should have in hand for their open shift today: every
 * desk takings row they recorded since their last shift close.
 */
export function shiftSummary(s: Snapshot, operator: string, day: string) {
  const closes = (s.office.shiftCloses ?? [])
    .filter((c) => c.operator === operator && c.businessDate === day)
    .sort((a, b) => a.closedAt.localeCompare(b.closedAt));
  const since = closes.at(-1)?.closedAt ?? "";
  const rows = takingsRows(s, day, day).filter(
    (row) => row.operator === operator && row.at > since,
  );
  const expected: Record<DeskMethod, number> = {
    Cash: 0,
    Card: 0,
    "Bank transfer": 0,
  };
  let school = 0;
  let thirdParty = 0;
  for (const row of rows) {
    if (
      row.method !== "Cash" &&
      row.method !== "Card" &&
      row.method !== "Bank transfer"
    )
      continue;
    expected[row.method] += row.cents;
    if (row.account === "School") school += row.cents;
    else thirdParty += row.cents;
  }
  return { since, rows, expected, school, thirdParty, closes };
}
