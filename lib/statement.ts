/**
 * Customer account statement (estratto conto): every purchase and payment in
 * date order with a running balance. A positive balance means the customer
 * still owes the school; a negative one is credit the school owes them.
 */
import { lessonName, type Snapshot } from "./model";

export type StatementLine = {
  id: string;
  date: string;
  at: string;
  kind:
    | "Booking"
    | "Payment"
    | "Refund"
    | "Prepaid voucher"
    | "Account credit"
    | "Credit return"
    | "Third-party"
    | "Paid by another account";
  description: string;
  reservationId?: string;
  /** Who the lesson is for, when that is not only the payer. */
  beneficiaries: string;
  method: string;
  charged: number;
  paid: number;
  balance: number;
};

export function customerStatement(
  s: Snapshot,
  customerId: string,
  options: { includeOther?: boolean } = {},
) {
  const customer = s.customers.find((c) => c.id === customerId);
  const lines: Omit<StatementLine, "balance">[] = [];
  if (!customer) return { lines: [], charged: 0, paid: 0, balance: 0 };
  const own = s.reservations.filter((r) => r.customerId === customerId);
  const ownIds = new Set(own.map((r) => r.id));
  for (const r of own) {
    const people = r.participants.map((p) => p.name).join(", ");
    const extras = (r.extras ?? []).reduce(
      (sum, line) => sum + line.cents * line.quantity,
      0,
    );
    const cancelled = r.status === "Cancelled";
    lines.push({
      id: r.id,
      date: r.createdAt.slice(0, 10),
      at: r.createdAt,
      kind: "Booking",
      description:
        lessonName(s, r) +
        " · " +
        r.date +
        (cancelled ? " · Cancelled" : "") +
        (r.discount ? " · Discount " + r.discount.reason : ""),
      reservationId: r.id,
      beneficiaries: people === customer.name ? "" : people,
      method: "",
      charged: cancelled ? 0 : r.total + extras,
      paid: 0,
    });
    if (r.prepaid && !r.prepaid.releasedAt)
      lines.push({
        id: r.id + ":prepaid",
        date: r.createdAt.slice(0, 10),
        at: r.createdAt,
        kind: "Prepaid voucher",
        description: lessonName(s, r),
        reservationId: r.id,
        beneficiaries: "",
        method: "Prepaid voucher",
        charged: 0,
        paid: r.prepaid.cents,
      });
  }
  // Paying from account credit only moves money already counted on deposit.
  for (const p of s.payments)
    if (ownIds.has(p.reservationId) && p.method !== "Account credit")
      lines.push({
        id: p.id,
        date: p.businessDate,
        at: p.at,
        kind: p.kind === "Refund" ? "Refund" : "Payment",
        description: p.reservationId,
        reservationId: p.reservationId,
        beneficiaries: "",
        method: p.method,
        charged: 0,
        paid: p.cents,
      });
  for (const e of s.office.cashEntries ?? []) {
    if (e.deletedAt) continue;
    const linked = !!e.reservationId && ownIds.has(e.reservationId);
    if (!linked && e.customerId !== customerId) continue;
    if (e.kind === "Cash entry") continue;
    // A third-party sale on its own is bought and paid in the same moment.
    const standalone = e.kind === "Third-party" && !e.reservationId;
    lines.push({
      id: e.id,
      date: e.businessDate,
      at: e.at,
      kind: e.kind,
      description: e.description,
      reservationId: e.reservationId,
      beneficiaries: "",
      method: e.method,
      charged: standalone ? e.cents : 0,
      paid: e.cents,
    });
  }
  if (options.includeOther) {
    const name = customer.name.toLowerCase();
    for (const r of s.reservations)
      if (
        r.customerId !== customerId &&
        r.participants.some((p) => p.name.toLowerCase() === name)
      ) {
        const payer = s.customers.find((c) => c.id === r.customerId);
        lines.push({
          id: r.id + ":other",
          date: r.createdAt.slice(0, 10),
          at: r.createdAt,
          kind: "Paid by another account",
          description:
            lessonName(s, r) + " · " + r.date + " · " + (payer?.name ?? ""),
          reservationId: r.id,
          beneficiaries: customer.name,
          method: "",
          charged: 0,
          paid: 0,
        });
      }
  }
  lines.sort(
    (a, b) =>
      (a.date + a.at).localeCompare(b.date + b.at) ||
      (a.kind === "Booking" ? -1 : 1),
  );
  let balance = 0;
  let charged = 0;
  let paid = 0;
  const withBalance = lines.map((line) => {
    balance += line.charged - line.paid;
    charged += line.charged;
    paid += line.paid;
    return { ...line, balance };
  });
  return { lines: withBalance, charged, paid, balance };
}
