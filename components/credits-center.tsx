"use client";

import { useState, type FormEvent } from "react";
import { euro, formatDay, paymentDay, type Snapshot } from "@/lib/model";
import type { PrepaidCredit } from "@/lib/office-model";
import { errorMessage, type Mutate } from "@/lib/client";
import { useUi } from "./app-language";
import { Button, Dialog, ErrorText, Field, labelOption } from "./ui";

export function CreditsCenter({
  school,
  mutate,
}: {
  school: Snapshot;
  mutate: Mutate;
}) {
  const { tr, language } = useUi();
  const [open, setOpen] = useState(false);
  const [pack, setPack] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [id, setId] = useState("");
  const [shown, setShown] = useState<PrepaidCredit>();
  const used = new Map<string, { cents: number; units: number }>();
  for (const booking of school.reservations) {
    const credit = booking.prepaid;
    if (!credit || credit.releasedAt) continue;
    const count = used.get(credit.id) ?? { cents: 0, units: 0 };
    count.cents += credit.cents;
    count.units += credit.units;
    used.set(credit.id, count);
  }
  async function issue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    const form = new FormData(event.currentTarget);
    const read = (name: string) => String(form.get(name) ?? "");
    const credit: PrepaidCredit = {
      id,
      customer: read("customer"),
      date: paymentDay(school),
      issuedCents: Math.round(Number(read("amount")) * 100),
      paymentMethod: read("method") as PrepaidCredit["paymentMethod"],
      reference: read("reference"),
      productId: pack ? read("product") : undefined,
      units: pack ? Number(read("units")) : undefined,
    };
    try {
      await mutate({ type: "issue-credit", credit });
      setOpen(false);
      setShown(credit);
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="panel settings-panel sms-broadcast">
      <summary>{tr("Gift vouchers and lesson passes")}</summary>
      <div className="stack">
        <Button
          variant="outline"
          onClick={() => {
            setId(
              crypto
                .randomUUID()
                .replaceAll("-", "")
                .slice(0, 20)
                .toUpperCase(),
            );
            setPack(false);
            setError("");
            setOpen(true);
          }}
        >
          {tr("Issue prepaid credit")}
        </Button>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                {[
                  "Date",
                  "Customer",
                  "Prepaid code",
                  "Amount collected",
                  "Balance",
                  "Payment reference",
                ].map((label) => (
                  <th key={label}>{tr(label)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(school.office.prepaidCredits ?? [])
                .toSorted((a, b) => b.date.localeCompare(a.date))
                .map((credit) => (
                  <tr key={credit.id}>
                    <td>{formatDay(credit.date, undefined, language)}</td>
                    <td>{credit.customer}</td>
                    <td>
                      <button
                        className="text-link"
                        onClick={() => setShown(credit)}
                      >
                        {credit.id}
                      </button>
                    </td>
                    <td>
                      {euro(credit.issuedCents, language)}
                      <small>{tr(credit.paymentMethod)}</small>
                    </td>
                    <td>
                      {credit.units === undefined
                        ? euro(
                            credit.issuedCents -
                              (used.get(credit.id)?.cents ?? 0),
                            language,
                          )
                        : tr("{count} lessons", {
                            count:
                              credit.units - (used.get(credit.id)?.units ?? 0),
                          })}
                    </td>
                    <td>{credit.reference}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>
      {open && (
        <Dialog
          title={tr("Issue prepaid credit")}
          onClose={() => setOpen(false)}
        >
          <form className="dialog-form stack" onSubmit={issue}>
            <p>
              {tr(
                "Collect the full amount before issuing a voucher or lesson pass.",
              )}
            </p>
            <div className="form-grid">
              <Field label={tr("Type")}>
                <select
                  value={pack ? "pack" : "gift"}
                  onChange={(e) => setPack(e.target.value === "pack")}
                >
                  <option value="gift">{tr("Gift voucher")}</option>
                  <option value="pack">{tr("Lesson pass")}</option>
                </select>
              </Field>
              <Field label={tr("Customer")}>
                <input name="customer" required maxLength={160} />
              </Field>
              <Field label={tr("Amount collected")}>
                <input
                  name="amount"
                  type="number"
                  required
                  min=".01"
                  max="100000"
                  step=".01"
                />
              </Field>
              <Field label={tr("Payment method")}>
                <select name="method">
                  {["Card", "Cash", "Bank transfer"].map(labelOption)}
                </select>
              </Field>
              <Field label={tr("Payment reference")}>
                <input name="reference" maxLength={160} required />
              </Field>
              {pack && (
                <>
                  <Field label={tr("Private lesson")}>
                    <select name="product" required>
                      <option value="">{tr("Choose a lesson")}</option>
                      {school.products.map((item) => (
                        <option value={item.id} key={item.id}>
                          {tr(item.name)}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label={tr("Lesson credits")}>
                    <input
                      name="units"
                      type="number"
                      min="1"
                      max="100"
                      required
                    />
                  </Field>
                </>
              )}
            </div>
            <ErrorText error={error} />
            <footer className="dialog-actions">
              <Button type="submit" disabled={busy}>
                {tr("Issue prepaid credit")}
              </Button>
            </footer>
          </form>
        </Dialog>
      )}
      {shown && (
        <Dialog
          title={tr(shown.productId ? "Lesson pass" : "Gift voucher")}
          onClose={() => setShown(undefined)}
        >
          <div className="dialog-form">
            <article className="sheet-print voucher">
              <h2>
                {school.settings.name} ·{" "}
                {tr(shown.productId ? "Lesson pass" : "Gift voucher")}
              </h2>
              <p>{shown.customer}</p>
              <p>{shown.id}</p>
              <p>
                {shown.units === undefined
                  ? euro(shown.issuedCents, language)
                  : tr("{count} lessons", { count: shown.units })}
              </p>
              <p>{tr("Redeem at the ski school desk.")}</p>
            </article>
            <Button className="no-print" onClick={() => window.print()}>
              {tr("Print / save PDF")}
            </Button>
          </div>
        </Dialog>
      )}
    </details>
  );
}
