"use client";
import { useMemo, useState } from "react";
import { Printer } from "lucide-react";
import { useUi } from "@/components/app-language";
import {
  accountCredit,
  euro,
  formatDay,
  type Customer,
  type Snapshot,
} from "@/lib/model";
import { customerStatement } from "@/lib/statement";
import { Button, Empty, cn } from "./ui";

const escape = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );

/** Account statement with a running balance, printable for the customer. */
export function CustomerStatement({
  school,
  customer,
  onBooking,
}: {
  school: Snapshot;
  customer: Customer;
  onBooking: (id: string) => void;
}) {
  const { tr, language } = useUi();
  const [includeOther, setIncludeOther] = useState(false);
  const statement = useMemo(
    () => customerStatement(school, customer.id, { includeOther }),
    [school, customer.id, includeOther],
  );
  const credit = accountCredit(school, customer.id);
  const describe = (balance: number) =>
    balance > 0
      ? tr("Customer owes {amount}", { amount: euro(balance, language) })
      : balance < 0
        ? tr("Credit {amount}", { amount: euro(-balance, language) })
        : tr("Settled");

  function print() {
    const upcoming = school.reservations
      .filter(
        (r) =>
          r.customerId === customer.id &&
          r.status !== "Cancelled" &&
          r.date >= school.settings.demoDate,
      )
      .sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
    const money = (cents: number) => (cents ? euro(cents, language) : "");
    const rows = statement.lines
      .map(
        (line) =>
          "<tr><td>" +
          escape(formatDay(line.date, undefined, language)) +
          "</td><td>" +
          escape(tr(line.kind)) +
          "</td><td>" +
          escape(line.description) +
          (line.beneficiaries
            ? "<br><small>" +
              escape(tr("For {names}", { names: line.beneficiaries })) +
              "</small>"
            : "") +
          "</td><td class=r>" +
          money(line.charged) +
          "</td><td class=r>" +
          money(line.paid) +
          "</td><td class=r>" +
          euro(line.balance, language) +
          "</td></tr>",
      )
      .join("");
    const lessons = upcoming
      .map(
        (r) =>
          "<li>" +
          escape(
            formatDay(
              r.date,
              { weekday: "short", day: "numeric", month: "short" },
              language,
            ) +
              " · " +
              String(Math.floor(r.start / 60)).padStart(2, "0") +
              ":" +
              String(r.start % 60).padStart(2, "0") +
              " · " +
              r.participants.map((p) => p.name).join(", "),
          ) +
          "</li>",
      )
      .join("");
    const page = window.open("", "_blank", "width=820,height=900");
    if (!page) return;
    page.document.write(
      "<!doctype html><html><head><meta charset=utf-8><title>" +
        escape(tr("Account statement") + " · " + customer.name) +
        "</title><style>body{font:13px system-ui,sans-serif;color:#13233a;margin:32px}h1{font-size:20px;margin:0}p{margin:4px 0 16px;color:#52657b}table{width:100%;border-collapse:collapse}th,td{padding:6px 8px;border-bottom:1px solid #dfe6ef;text-align:left;vertical-align:top}th{font-size:11px;text-transform:uppercase;color:#52657b}.r{text-align:right;font-variant-numeric:tabular-nums}small{color:#52657b}.total{margin-top:14px;font-size:16px;font-weight:700;text-align:right}h2{font-size:14px;margin:22px 0 6px}</style></head><body><h1>" +
        escape(school.settings.legalName || school.settings.name) +
        "</h1><p>" +
        escape(
          tr("Account statement") +
            " · " +
            customer.name +
            " · " +
            formatDay(school.settings.demoDate, undefined, language),
        ) +
        "</p><table><thead><tr><th>" +
        [
          tr("Date"),
          tr("Type"),
          tr("Description"),
          tr("Charged"),
          tr("Paid"),
          tr("Balance"),
        ]
          .map(escape)
          .join("</th><th>") +
        "</th></tr></thead><tbody>" +
        rows +
        "</tbody></table><div class=total>" +
        escape(describe(statement.balance)) +
        "</div>" +
        (lessons
          ? "<h2>" +
            escape(tr("Upcoming lessons")) +
            "</h2><ul>" +
            lessons +
            "</ul>"
          : "") +
        "</body></html>",
    );
    page.document.close();
    page.focus();
    page.print();
  }

  return (
    <div className="dialog-form statement">
      <div className="statement-summary">
        <div>
          <small>{tr("Charged")}</small>
          <strong>{euro(statement.charged, language)}</strong>
        </div>
        <div>
          <small>{tr("Paid")}</small>
          <strong>{euro(statement.paid, language)}</strong>
        </div>
        <div
          className={cn(
            "statement-balance",
            statement.balance > 0 && "owes",
            statement.balance < 0 && "credit",
          )}
        >
          <small>{tr("Balance")}</small>
          <strong>{describe(statement.balance)}</strong>
        </div>
        {credit > 0 && (
          <div>
            <small>{tr("Account credit to use")}</small>
            <strong>{euro(credit, language)}</strong>
          </div>
        )}
      </div>
      <div className="statement-tools">
        <label className="check">
          <input
            type="checkbox"
            checked={includeOther}
            onChange={(e) => setIncludeOther(e.target.checked)}
          />{" "}
          {tr("Include lessons paid by another account")}
        </label>
        <Button
          variant="outline"
          size="small"
          onClick={print}
          disabled={!statement.lines.length}
        >
          <Printer size={15} aria-hidden /> {tr("Print statement")}
        </Button>
      </div>
      {statement.lines.length ? (
        <div className="table-scroll">
          <table className="statement-table">
            <thead>
              <tr>
                <th>{tr("Date")}</th>
                <th>{tr("Type")}</th>
                <th>{tr("Description")}</th>
                <th className="align-right">{tr("Charged")}</th>
                <th className="align-right">{tr("Paid")}</th>
                <th className="align-right">{tr("Balance")}</th>
              </tr>
            </thead>
            <tbody>
              {statement.lines.map((line) => (
                <tr
                  key={line.id}
                  className={cn(
                    line.paid < 0 && "takings-refund",
                    line.kind === "Account credit" && "takings-credit",
                    line.kind === "Paid by another account" &&
                      "statement-other",
                  )}
                >
                  <td>{formatDay(line.date, undefined, language)}</td>
                  <td>
                    {tr(line.kind)}
                    {line.method && <small>{tr(line.method)}</small>}
                  </td>
                  <td>
                    {line.reservationId ? (
                      <button
                        className="text-link"
                        onClick={() => onBooking(line.reservationId!)}
                      >
                        {line.description}
                      </button>
                    ) : (
                      line.description
                    )}
                    {line.beneficiaries && (
                      <small>
                        {tr("For {names}", { names: line.beneficiaries })}
                      </small>
                    )}
                  </td>
                  <td className="align-right">
                    {line.charged ? euro(line.charged, language) : ""}
                  </td>
                  <td className="align-right">
                    {line.paid ? euro(line.paid, language) : ""}
                  </td>
                  <td className="align-right statement-running">
                    {euro(line.balance, language)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty title={tr("No purchases or payments yet")} />
      )}
      <p className="muted">
        {tr(
          "A positive balance is owed by the customer; a negative balance is credit the school owes them.",
        )}
      </p>
    </div>
  );
}
