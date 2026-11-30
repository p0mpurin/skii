import { test } from "node:test";
import assert from "node:assert/strict";
import { seed } from "../lib/seed";
import { applyMutation } from "../lib/mutations";
import { filterTakings, takingsRows, takingsTotals } from "../lib/takings";

test("the takings register lists a day's payments in time order with staff and totals", () => {
  const s = seed();
  const day = s.settings.demoDate;
  const rows = takingsRows(s, day, day);
  assert.ok(rows.length > 0);
  assert.ok(rows.every((row) => row.date === day));
  for (let i = 1; i < rows.length; i++)
    assert.ok(rows[i - 1].date + rows[i - 1].at <= rows[i].date + rows[i].at);
  assert.ok(rows.every((row) => /^\d{2}:\d{2}$/.test(row.time)));
  assert.ok(
    rows.every((row) => row.operator),
    "every row names who took it",
  );
  assert.ok(
    rows
      .filter((row) => row.channel === "Online")
      .every((row) => row.method === "Online" && row.operator === "Online"),
  );
  const totals = takingsTotals(rows);
  const sum = [...totals.byMethod.values()].reduce((a, b) => a + b, 0);
  assert.equal(sum, totals.total);
  assert.equal(
    totals.total,
    rows.reduce((n, row) => n + row.cents, 0),
  );
});

test("refunds and gift voucher sales appear in the register and its filters", () => {
  const s = seed();
  const day = s.settings.demoDate;
  const paid = s.reservations.find(
    (r) =>
      r.date >= day &&
      r.status === "Confirmed" &&
      s.payments.some(
        (p) => p.reservationId === r.id && p.method === "Card" && p.cents > 0,
      ),
  )!;
  applyMutation(s, {
    type: "payment",
    id: paid.id,
    cents: 1000,
    kind: "Refund",
    method: "Cash",
  });
  applyMutation(s, {
    type: "issue-credit",
    credit: {
      id: "gift-test",
      customer: s.customers[0].name,
      date: day,
      issuedCents: 15000,
      paymentMethod: "Card",
      reference: "GIFT-TEST",
    },
  });
  const rows = takingsRows(s, day, day);
  const refund = rows.find((row) => row.type === "Refund")!;
  assert.equal(refund.cents, -1000);
  assert.equal(refund.method, "Cash");
  const gift = rows.find((row) => row.type === "Gift voucher")!;
  assert.equal(gift.cents, 15000);
  assert.equal(gift.reference, "GIFT-TEST");
  assert.ok(gift.town, "gift buyer's residence comes from the customer");

  const refunds = filterTakings(rows, { from: day, to: day, type: "Refund" });
  assert.deepEqual(
    refunds.map((row) => row.id),
    [refund.id],
  );
  assert.equal(takingsTotals(refunds).refunds, -1000);
  assert.ok(
    filterTakings(rows, { from: day, to: day, search: "gift-test" }).some(
      (row) => row.id === "gift-test",
    ),
  );
  const desk = filterTakings(rows, { from: day, to: day, channel: "Desk" });
  assert.ok(desk.every((row) => row.channel === "Desk"));
  const cash = filterTakings(rows, { from: day, to: day, method: "Cash" });
  assert.ok(cash.length && cash.every((row) => row.method === "Cash"));
});

test("a period covers every day between its ends", () => {
  const s = seed(true, "stress");
  const day = s.settings.demoDate;
  const from = "2027-01-15";
  const rows = takingsRows(s, from, day);
  assert.equal(
    rows.length,
    s.payments.filter((p) => p.businessDate >= from && p.businessDate <= day)
      .length +
      (s.office.prepaidCredits ?? []).filter(
        (c) => c.date >= from && c.date <= day,
      ).length +
      (s.office.cashEntries ?? []).filter(
        (e) => !e.deletedAt && e.businessDate >= from && e.businessDate <= day,
      ).length,
  );
  assert.ok(new Set(rows.map((row) => row.date)).size > 1);
});
