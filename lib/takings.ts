/**
 * Takings register (registro cronologico incassi): every amount the school
 * took or returned, in time order, with who recorded it and how it was paid.
 */
import { allocation, type Discipline, type Snapshot } from "./model";

export type TakingsType = "Private" | "Group" | "Refund" | "Gift voucher";
export type TakingsMethod = "Cash" | "Card" | "Bank transfer" | "Online";
export type TakingsChannel = "Desk" | "Online" | "Partner";

export type TakingsRow = {
  id: string;
  date: string;
  /** Rome wall-clock time it was recorded, "HH:MM"; empty when unknown. */
  time: string;
  sortKey: string;
  type: TakingsType;
  method: TakingsMethod;
  /** What the customer paid (negative for refunds), in cents. */
  cents: number;
  customer: string;
  customerId?: string;
  taxCode: string;
  street: string;
  town: string;
  reservationId?: string;
  voucher?: string;
  discipline?: Discipline;
  /** Instructor for private lessons, course name for groups. */
  lesson: string;
  operator: string;
  channel: TakingsChannel;
  partnerId?: string;
  partner?: string;
  reference: string;
};

export type TakingsFilter = {
  from: string;
  to: string;
  type?: TakingsType | "";
  method?: TakingsMethod | "";
  operator?: string;
  /** "", "Desk", "Online", "Partner", "exclude-partners" or a partner id. */
  channel?: string;
  discipline?: string;
  search?: string;
};

const methodOf = (method: string): TakingsMethod =>
  method === "Cash"
    ? "Cash"
    : method === "Card"
      ? "Card"
      : method === "Bank transfer"
        ? "Bank transfer"
        : "Online";

const romeTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Rome",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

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
  const rows: TakingsRow[] = [];
  for (const p of s.payments) {
    if (p.businessDate < from || p.businessDate > to) continue;
    const r = reservations.get(p.reservationId);
    const c = r ? customers.get(r.customerId) : undefined;
    const online =
      p.method === "Stripe Connect" || p.method === "Simulated card";
    const partnerId = r?.salesPartner?.id;
    const instructor = r ? allocation(s, r) : null;
    rows.push({
      id: p.id,
      date: p.businessDate,
      time: romeTime.format(new Date(p.at)),
      sortKey: p.businessDate + p.at,
      type: p.kind === "Refund" ? "Refund" : r?.courseId ? "Group" : "Private",
      method: methodOf(p.method),
      cents: p.allocation?.gross ?? p.cents,
      customer: c?.name ?? "Guest",
      customerId: c?.id,
      taxCode: c?.taxCode ?? "",
      street: c?.address?.street ?? "",
      town: c?.address
        ? [c.address.zip, c.address.city, c.address.country]
            .filter(Boolean)
            .join(" ")
        : "",
      reservationId: r?.id ?? p.reservationId,
      voucher: r?.voucher,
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
    });
  }
  for (const credit of s.office.prepaidCredits ?? []) {
    if (credit.date < from || credit.date > to) continue;
    const c = customersByName.get(credit.customer);
    rows.push({
      id: credit.id,
      date: credit.date,
      time: credit.at ? romeTime.format(new Date(credit.at)) : "",
      sortKey: credit.date + (credit.at ?? ""),
      type: "Gift voucher",
      method: methodOf(credit.paymentMethod),
      cents: credit.issuedCents,
      customer: credit.customer,
      customerId: c?.id,
      taxCode: c?.taxCode ?? "",
      street: c?.address?.street ?? "",
      town: c?.address
        ? [c.address.zip, c.address.city, c.address.country]
            .filter(Boolean)
            .join(" ")
        : "",
      lesson: "",
      operator: credit.operator ?? "",
      channel: "Desk",
      reference: credit.reference,
    });
  }
  return rows.sort(
    (a, b) => a.sortKey.localeCompare(b.sortKey) || a.id.localeCompare(b.id),
  );
}

export function filterTakings(rows: TakingsRow[], f: TakingsFilter) {
  const query = f.search?.trim().toLowerCase() ?? "";
  return rows.filter(
    (row) =>
      (!f.type || row.type === f.type) &&
      (!f.method || row.method === f.method) &&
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
        ]
          .join(" ")
          .toLowerCase()
          .includes(query)),
  );
}

export const takingsMethods: TakingsMethod[] = [
  "Cash",
  "Card",
  "Bank transfer",
  "Online",
];

/** Totals per payment method plus refunds and the grand total. */
export function takingsTotals(rows: TakingsRow[]) {
  const byMethod = new Map<TakingsMethod, number>(
    takingsMethods.map((m) => [m, 0]),
  );
  let refunds = 0;
  let total = 0;
  for (const row of rows) {
    byMethod.set(row.method, (byMethod.get(row.method) ?? 0) + row.cents);
    if (row.cents < 0) refunds += row.cents;
    total += row.cents;
  }
  return { byMethod, refunds, total, count: rows.length };
}
