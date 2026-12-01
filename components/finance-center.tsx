"use client";
import { useUi } from "@/components/app-language";
import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  CalendarDays,
  Download,
  Euro,
  FileText,
  Landmark,
  Plus,
  Wallet,
} from "lucide-react";
import {
  euro,
  formatDay,
  paymentDay,
  type Snapshot,
  isPaidBlock,
} from "@/lib/model";
import { CreditsCenter } from "./credits-center";
import { TakingsRegister, type CashViewer } from "./takings-register";
import { TaxCodeField } from "./booking";
import { type FiscalInvoice } from "@/lib/office-model";
import { errorMessage, type Mutate } from "@/lib/client";
import {
  Badge,
  Button,
  Dialog,
  Empty,
  ErrorText,
  Field,
  Pager,
  Searchbox,
  exportFile,
  labelOption,
} from "./ui";

function csv(data: (string | number)[][]) {
  return (
    "\ufeff" +
    data
      .map((row) =>
        row
          .map((value) => {
            let cell = String(value);
            if (typeof value === "string" && /^[\s]*[=+\-@\t\r\n]/.test(cell))
              cell = "'" + cell;
            return '"' + cell.replaceAll('"', '""') + '"';
          })
          .join(","),
      )
      .join("\r\n")
  );
}
const amount = (cents: number) => (cents / 100).toFixed(2);
export function FinanceCenter({
  school,
  mutate,
  onOpen,
  viewer,
}: {
  school: Snapshot;
  mutate: Mutate;
  onOpen: (id: string) => void;
  viewer: CashViewer;
}) {
  const { tr, language } = useUi();
  const [tab, setTab] = useState("Daily takings");
  const [period, setPeriod] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [fiscalPayment, setFiscalPayment] = useState<{
    id: string;
    reference?: string;
  }>();
  const [settling, setSettling] = useState(false);
  const [editing, setEditing] = useState<FiscalInvoice | "new" | null>(null);
  const reservations = useMemo(
    () => new Map(school.reservations.map((r) => [r.id, r])),
    [school.reservations],
  );
  const customers = useMemo(
    () => new Map(school.customers.map((c) => [c.id, c])),
    [school.customers],
  );
  const month = (date: string) => !period || date.startsWith(period);
  const query = search.trim().toLowerCase();
  const readCustomer = (id: string) =>
    customers.get(reservations.get(id)?.customerId ?? "")?.name ?? "Guest";
  const payments = school.payments
    .filter(
      (p) =>
        month(p.businessDate) &&
        (!query ||
          (
            p.reservationId +
            " " +
            readCustomer(p.reservationId) +
            " " +
            p.method
          )
            .toLowerCase()
            .includes(query)),
    )
    .toSorted(
      (a, b) =>
        b.businessDate.localeCompare(a.businessDate) ||
        b.at.localeCompare(a.at),
    );
  const docs = school.office.invoices
    .filter(
      (i) =>
        month(i.date) &&
        (!query ||
          (
            i.number +
            " " +
            i.customer +
            " " +
            (i.taxCode ?? "") +
            " " +
            i.sdi +
            " " +
            i.reservationId
          )
            .toLowerCase()
            .includes(query)),
    )
    .toSorted(
      (a, b) =>
        b.date.localeCompare(a.date) || b.number.localeCompare(a.number),
    );
  const payouts = school.office.payouts
    .filter(
      (p) =>
        month(p.arrival) &&
        (!query || (p.id + " " + p.status).toLowerCase().includes(query)),
    )
    .toSorted((a, b) => b.arrival.localeCompare(a.arrival));
  const totals = payments.reduce(
    (t, p) => ({
      gross: t.gross + (p.allocation?.gross ?? p.cents),
      school: t.school + (p.allocation?.school ?? p.cents),
      fee: t.fee + (p.allocation?.fee ?? 0),
    }),
    { gross: 0, school: 0, fee: 0 },
  );
  const bankPaid = payouts
    .filter((p) => p.status === "paid" && p.currency === "eur")
    .reduce((n, p) => n + p.amount, 0);
  const settlements = school.instructors
    .filter((instructor) => instructor.name.toLowerCase().includes(query))
    .map((instructor) => {
      const deliveries = (school.office.deliveries ?? []).filter(
        (item) => item.instructorId === instructor.id && month(item.date),
      );
      const payments = (school.office.instructorPayments ?? []).filter(
        (item) => item.instructorId === instructor.id && month(item.date),
      );
      // Paid duties count once their day has arrived, like delivered lessons.
      const duties = instructor.blocks.filter(
        (b) => isPaidBlock(b) && b.date <= paymentDay(school) && month(b.date),
      );
      const dutyMinutes = duties.reduce((sum, b) => sum + b.end - b.start, 0);
      const minutes =
        dutyMinutes + deliveries.reduce((sum, item) => sum + item.duration, 0);
      const earned =
        deliveries.reduce(
          (sum, item) => sum + Math.round((item.duration * item.rate) / 60),
          0,
        ) +
        duties.reduce(
          (sum, b) =>
            sum +
            Math.round(
              ((b.end - b.start) * (b.rate ?? instructor.hourlyRate ?? 0)) / 60,
            ),
          0,
        );
      const paid = (kind: "Advance" | "Settlement") =>
        payments
          .filter((item) => item.kind === kind)
          .reduce((sum, item) => sum + item.cents, 0);
      const advances = paid("Advance"),
        settled = paid("Settlement");
      return {
        instructor,
        minutes,
        dutyMinutes,
        earned,
        advances,
        settled,
        balance: earned - advances - settled,
        payments,
      };
    })
    .filter(
      (row) => row.minutes || row.payments.length || row.instructor.hourlyRate,
    );
  const headers = {
    Settlements: [
      "Instructor",
      "Codice fiscale",
      "Delivered minutes",
      "Earned EUR",
      "Advances EUR",
      "Settlements EUR",
      "Balance EUR",
    ],
    Payments: [
      "Date",
      "Reservation",
      "Customer",
      "Codice fiscale",
      "Type",
      "Method",
      "Customer total EUR",
      "Platform fee EUR",
      "School amount EUR",
      "Fiscal document reference",
    ],
    Invoices: [
      "Issue date",
      "Invoice number",
      "Customer",
      "Codice fiscale",
      "Booking",
      "Total EUR",
      "VAT EUR",
      "SdI reference",
      "Status",
      "Document URL",
    ],
    Payouts: [
      "Expected arrival",
      "Stripe payout",
      "Status",
      "Currency",
      "Amount",
    ],
  };
  function exportTable() {
    const rows =
      tab === "Settlements"
        ? settlements.map(
            ({ instructor, minutes, earned, advances, settled, balance }) => [
              instructor.name,
              instructor.taxCode ?? "",
              minutes,
              amount(earned),
              amount(advances),
              amount(settled),
              amount(balance),
            ],
          )
        : tab === "Payments"
          ? payments.map((p) => [
              p.businessDate,
              p.reservationId,
              readCustomer(p.reservationId),
              customers.get(reservations.get(p.reservationId)?.customerId ?? "")
                ?.taxCode ?? "",
              p.kind,
              p.method,
              amount(p.allocation?.gross ?? p.cents),
              amount(p.allocation?.fee ?? 0),
              amount(p.allocation?.school ?? p.cents),
              p.fiscalReference ?? "",
            ])
          : tab === "Invoices"
            ? docs.map((d) => [
                d.date,
                d.number,
                d.customer,
                d.taxCode ?? "",
                d.reservationId,
                amount(d.total),
                amount(d.tax),
                d.sdi,
                d.status,
                d.documentUrl,
              ])
            : payouts.map((p) => [
                p.arrival,
                p.id,
                p.status,
                p.currency.toUpperCase(),
                amount(p.amount),
              ]);
    exportFile(
      "skioffice-" + tab.toLowerCase() + ".csv",
      csv([headers[tab as keyof typeof headers], ...rows]),
      "text/csv;charset=utf-8",
    );
  }
  const length =
    tab === "Settlements"
      ? settlements.length
      : tab === "Payments"
        ? payments.length
        : tab === "Invoices"
          ? docs.length
          : payouts.length;
  const current = Math.min(page, Math.max(0, Math.ceil(length / 15) - 1));
  const start = current * 15,
    end = start + 15;
  return (
    <>
      <header className="page-heading">
        <div>
          <h1>{tr("Finance")}</h1>
          <p>
            {tr(
              "Payments, school allocations and documents for your accountant.",
            )}
          </p>
        </div>
        <div className="heading-actions">
          {tab === "Invoices" && (
            <Button onClick={() => setEditing("new")}>
              <Plus size={17} /> {tr("Add invoice record")}
            </Button>
          )}
          {tab === "Settlements" && (
            <Button
              onClick={() => setSettling(true)}
              disabled={!school.instructors.length}
            >
              <Plus size={17} /> {tr("Record instructor payment")}
            </Button>
          )}
          {tab !== "Daily takings" && (
            <Button variant="outline" onClick={exportTable}>
              <Download size={16} />{" "}
              {tr(
                tab === "Invoices"
                  ? "Export invoices"
                  : tab === "Payouts"
                    ? "Export payouts"
                    : tab === "Settlements"
                      ? "Export settlements"
                      : "Export payments",
              )}
            </Button>
          )}
        </div>
      </header>
      <div className="metrics-grid finance-metrics">
        {[
          {
            name: "Customer payments",
            value: totals.gross,
            icon: Euro,
            color: "blue",
            detail: "Net of recorded refunds",
          },
          {
            name: "School allocation",
            value: totals.school,
            icon: Wallet,
            color: "green",
            detail: "Online allocations and desk receipts",
          },
          {
            name: "Platform fees",
            value: totals.fee,
            icon: FileText,
            color: "violet",
            detail: "Before Stripe processing costs",
          },
          {
            name: "Bank payouts",
            value: bankPaid,
            icon: Landmark,
            color: "amber",
            detail: school.demo
              ? "Fictional demo payouts"
              : "Paid by Stripe in this period",
          },
        ].map((m) => (
          <article key={tr(m.name)} className="metric-card">
            <span className={"tile-icon " + m.color}>
              <m.icon size={17} />
            </span>
            <p>{tr(m.name)}</p>
            <strong>{euro(m.value, language)}</strong>
            <small>{tr(m.detail)}</small>
          </article>
        ))}
      </div>
      <section className="panel table-panel">
        <header className="panel-header">
          <div>
            <h2>{tr("Finance register")}</h2>
            <p>{tr("EUR · Europe/Rome")}</p>
          </div>
        </header>
        <nav className="tabs" aria-label={tr("Finance sections")}>
          {[
            "Daily takings",
            "Payments",
            "Invoices",
            "Payouts",
            "Settlements",
          ].map((t) => (
            <button
              className={t === tab ? "selected" : ""}
              key={t}
              onClick={() => {
                setTab(t);
                setPage(0);
                setSearch("");
              }}
            >
              {tr(t)}
            </button>
          ))}
        </nav>
        {tab === "Daily takings" && (
          <TakingsRegister
            school={school}
            onOpen={onOpen}
            mutate={mutate}
            viewer={viewer}
          />
        )}
        {tab !== "Daily takings" && (
          <div className="table-filters">
            <Searchbox
              placeholder={
                tab === "Settlements"
                  ? tr("Search instructors…")
                  : tab === "Invoices"
                    ? tr("Search invoices…")
                    : tab === "Payouts"
                      ? tr("Search payouts…")
                      : tr("Search payments…")
              }
              value={search}
              onChange={(v) => {
                setSearch(v);
                setPage(0);
              }}
            />
            <label className="finance-month">
              <CalendarDays size={15} />
              <input
                type="month"
                aria-label={tr("Reporting month")}
                value={period}
                onChange={(e) => {
                  setPeriod(e.target.value);
                  setPage(0);
                }}
              />
            </label>
            {period && (
              <Button
                variant="ghost"
                size="small"
                onClick={() => setPeriod("")}
              >
                {tr("All dates")}
              </Button>
            )}
          </div>
        )}
        {tab === "Payments" &&
          (length ? (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>{tr("Date")}</th>
                    <th>{tr("Booking")}</th>
                    <th>{tr("Payment")}</th>
                    <th className="align-right">{tr("Customer paid")}</th>
                    <th className="align-right">{tr("Platform fee")}</th>
                    <th className="align-right">{tr("School share")}</th>
                    <th>{tr("Document")}</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.slice(start, end).map((p) => {
                    const r = reservations.get(p.reservationId);
                    return (
                      <tr key={p.id}>
                        <td>
                          {formatDay(p.businessDate, undefined, language)}
                        </td>
                        <td>
                          <button
                            className="text-link"
                            onClick={() => onOpen(p.reservationId)}
                          >
                            {p.reservationId}
                          </button>
                          <small>{readCustomer(p.reservationId)}</small>
                        </td>
                        <td>
                          {tr(p.kind)}
                          <small>{tr(p.method)}</small>
                        </td>
                        <td className="align-right">
                          {euro(p.allocation?.gross ?? p.cents, language)}
                        </td>
                        <td className="align-right">
                          {euro(p.allocation?.fee ?? 0, language)}
                        </td>
                        <td className="align-right">
                          <strong>
                            {euro(p.allocation?.school ?? p.cents, language)}
                          </strong>
                        </td>
                        <td>
                          {r && (
                            <Link
                              className="finance-document"
                              href={"/receipt/" + encodeURIComponent(r.voucher)}
                            >
                              <FileText size={14} /> {tr("Receipt")}{" "}
                              <ArrowUpRight size={12} />
                            </Link>
                          )}
                          {["Card", "Cash", "Bank transfer"].includes(
                            p.method,
                          ) && (
                            <button
                              className="text-link fiscal-reference"
                              onClick={() =>
                                setFiscalPayment({
                                  id: p.id,
                                  reference: p.fiscalReference,
                                })
                              }
                            >
                              {p.fiscalReference || tr("Link fiscal document")}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty title={tr("No payments match these filters")} />
          ))}
        {tab === "Invoices" && (
          <>
            <div className="finance-note">
              <FileText size={16} />{" "}
              {tr(
                "Track invoices issued through your fiscal provider. Attach the official document link and SdI reference for reconciliation.",
              )}
            </div>
            {length ? (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>{tr("Invoice")}</th>
                      <th>{tr("Issued")}</th>
                      <th>{tr("Customer")}</th>
                      <th>{tr("SdI reference")}</th>
                      <th>{tr("Status")}</th>
                      <th className="align-right">{tr("VAT")}</th>
                      <th className="align-right">{tr("Total")}</th>
                      <th>{tr("Document")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {docs.slice(start, end).map((i) => (
                      <tr key={i.id}>
                        <td>
                          <button
                            className="text-link"
                            onClick={() => setEditing(i)}
                          >
                            {i.number}
                          </button>
                          <small>{i.reservationId}</small>
                        </td>
                        <td>{formatDay(i.date, undefined, language)}</td>
                        <td>
                          {i.customer}
                          <small>{i.taxCode}</small>
                        </td>
                        <td>{i.sdi || "—"}</td>
                        <td>
                          <Badge value={i.status} />
                        </td>
                        <td className="align-right">{euro(i.tax, language)}</td>
                        <td className="align-right">
                          <strong>{euro(i.total, language)}</strong>
                        </td>
                        <td>
                          {i.xml && (
                            <a
                              className="finance-document"
                              href={
                                "/api/finance/invoice?id=" +
                                encodeURIComponent(i.id)
                              }
                              download
                            >
                              <Download size={14} /> {tr("Download XML")}
                            </a>
                          )}
                          {i.documentUrl ? (
                            <a
                              className="finance-document"
                              href={i.documentUrl}
                              target="_blank"
                              rel="noreferrer"
                            >
                              {tr("Open")} <ArrowUpRight size={13} />
                            </a>
                          ) : i.xml ? null : (
                            "—"
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty title={tr("No invoices in this view")}>
                {tr(
                  "Add an invoice record to keep its document, tax amount and status together.",
                )}
              </Empty>
            )}
          </>
        )}
        {tab === "Settlements" && (
          <>
            <div className="finance-note">
              <Wallet size={16} />{" "}
              {tr(
                "Delivered lessons use the instructor’s rate at the time of confirmation. Record advances and settlements after paying the instructor.",
              )}
            </div>
            {length ? (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      {[
                        "Instructor",
                        "Delivered hours",
                        "Earned",
                        "Advances",
                        "Settlements",
                        "Balance",
                      ].map((label) => (
                        <th key={label}>{tr(label)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {settlements
                      .slice(start, end)
                      .map(
                        ({
                          instructor,
                          minutes,
                          earned,
                          advances,
                          settled,
                          balance,
                          payments,
                        }) => (
                          <tr key={instructor.id}>
                            <td>
                              {instructor.name}
                              <small>{instructor.taxCode}</small>
                              {payments.length > 0 && (
                                <details>
                                  <summary>{tr("Payment history")}</summary>
                                  {payments
                                    .toSorted((a, b) =>
                                      b.date.localeCompare(a.date),
                                    )
                                    .map((payment) => (
                                      <small key={payment.id}>
                                        {formatDay(
                                          payment.date,
                                          undefined,
                                          language,
                                        )}{" "}
                                        · {tr(payment.kind)} ·{" "}
                                        {euro(payment.cents, language)} ·{" "}
                                        {payment.reference}
                                      </small>
                                    ))}
                                </details>
                              )}
                            </td>
                            <td>
                              {new Intl.NumberFormat(language, {
                                maximumFractionDigits: 2,
                              }).format(minutes / 60)}
                            </td>
                            {[earned, advances, settled, balance].map(
                              (cents, index) => (
                                <td key={index}>{euro(cents, language)}</td>
                              ),
                            )}
                          </tr>
                        ),
                      )}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty title={tr("No instructor settlements in this view")} />
            )}
          </>
        )}
        {tab === "Payouts" &&
          (length ? (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>{tr("Expected arrival")}</th>
                    <th>{tr("Stripe payout")}</th>
                    <th>{tr("Status")}</th>
                    <th className="align-right">{tr("Amount")}</th>
                  </tr>
                </thead>
                <tbody>
                  {payouts.slice(start, end).map((p) => (
                    <tr key={p.id}>
                      <td>{formatDay(p.arrival, undefined, language)}</td>
                      <td>{p.id}</td>
                      <td>
                        <Badge
                          value={p.status[0].toUpperCase() + p.status.slice(1)}
                        />
                      </td>
                      <td className="align-right">
                        <strong>
                          {new Intl.NumberFormat(
                            language === "en" ? "en-IE" : language,
                            {
                              style: "currency",
                              currency: p.currency,
                            },
                          ).format(p.amount / 100)}
                        </strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty title={tr("No bank payouts recorded")}>
              {tr(
                "Payouts appear here when Stripe sends updates for the school’s connected account.",
              )}
            </Empty>
          ))}
        {tab !== "Daily takings" && length > 0 && (
          <Pager page={current} size={15} count={length} onChange={setPage} />
        )}
      </section>
      <CreditsCenter school={school} mutate={mutate} />
      {fiscalPayment && (
        <FiscalReferenceEditor
          payment={fiscalPayment}
          mutate={mutate}
          onClose={() => setFiscalPayment(undefined)}
        />
      )}
      {settling && (
        <SettlementEditor
          school={school}
          mutate={mutate}
          onClose={() => setSettling(false)}
        />
      )}
      {editing && (
        <InvoiceEditor
          key={editing === "new" ? "new" : editing.id}
          value={editing === "new" ? undefined : editing}
          date={paymentDay(school)}
          school={school}
          mutate={mutate}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}
function InvoiceEditor({
  value,
  date,
  school,
  mutate,
  onClose,
}: {
  value?: FiscalInvoice;
  date: string;
  school: Snapshot;
  mutate: Mutate;
  onClose: () => void;
}) {
  const { tr } = useUi();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [recipient, setRecipient] = useState(value?.customer ?? "");
  const [taxCode, setTaxCode] = useState(value?.taxCode ?? "");
  const [includeXml, setIncludeXml] = useState(!!value?.xml);
  const recipients = [
    ...school.customers.map((person) => ({
      ...person,
      key: "customer:" + person.id,
    })),
    ...school.instructors.map((person) => ({
      ...person,
      key: "instructor:" + person.id,
    })),
  ].filter((person) => person.taxCode);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(e.currentTarget);
    const read = (key: string) => String(form.get(key) ?? "");
    try {
      await mutate({
        type: "invoice",
        invoice: {
          id: value?.id ?? crypto.randomUUID(),
          number: read("number"),
          date: read("date"),
          customer: read("customer"),
          taxCode,
          reservationId: read("booking"),
          total: Math.round(Number(read("total")) * 100),
          tax: Math.round(Number(read("tax")) * 100),
          status: read("status") as FiscalInvoice["status"],
          sdi: read("sdi"),
          documentUrl: read("url"),
          xml: includeXml
            ? {
                recipientAddress: {
                  street: read("street"),
                  zip: read("zip"),
                  city: read("city"),
                  province: read("province"),
                },
                recipientCode: read("recipientCode"),
                vatId: read("vatId") || undefined,
                description: read("description"),
                rate: Number(read("rate")),
                nature: read("nature").trim().toUpperCase() || undefined,
                sequence: read("sequence"),
              }
            : undefined,
        },
      });
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      onClose={onClose}
      title={
        value
          ? tr("Invoice {number}", { number: value.number })
          : tr("Add invoice record")
      }
      subtitle={tr(
        "Record an invoice or prepare domestic invoice XML for your fiscal provider.",
      )}
      drawer
    >
      <form className="dialog-form" onSubmit={save}>
        <div className="form-grid">
          <Field label={tr("Invoice number")}>
            <input name="number" required defaultValue={value?.number} />
          </Field>
          <Field label={tr("Issue date")}>
            <input
              type="date"
              name="date"
              required
              defaultValue={value?.date ?? date}
            />
          </Field>
          {recipients.length > 0 && (
            <Field label={tr("Use saved billing details")} wide>
              <select
                defaultValue=""
                onChange={(event) => {
                  const person = recipients.find(
                    (item) => item.key === event.target.value,
                  );
                  if (person) {
                    setRecipient(person.name);
                    setTaxCode(person.taxCode ?? "");
                  }
                }}
              >
                <option value="">
                  {tr("Select a customer or instructor")}
                </option>
                {recipients.map((person) => (
                  <option key={person.key} value={person.key}>
                    {person.name} · {person.taxCode}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label={tr("Customer or business")}>
            <input
              name="customer"
              required
              value={recipient}
              onChange={(event) => setRecipient(event.target.value)}
            />
          </Field>
          <TaxCodeField value={taxCode} onChange={setTaxCode} />
          <Field label={tr("Booking reference (optional)")}>
            <input name="booking" defaultValue={value?.reservationId} />
          </Field>
          <Field label={tr("Invoice total (€)")}>
            <input
              name="total"
              type="number"
              min=".01"
              step=".01"
              required
              defaultValue={value ? value.total / 100 : ""}
            />
          </Field>
          <Field label={tr("VAT amount (€)")}>
            <input
              name="tax"
              type="number"
              min="0"
              step=".01"
              required
              defaultValue={value ? value.tax / 100 : 0}
            />
          </Field>
          <Field label={tr("SdI reference")}>
            <input name="sdi" defaultValue={value?.sdi} />
          </Field>
          <Field label={tr("Invoice status")}>
            <select name="status" defaultValue={value?.status ?? "Draft"}>
              {["Draft", "Sent", "Accepted", "Rejected"].map(labelOption)}
            </select>
          </Field>
          <Field label={tr("Official document URL (HTTPS)")} wide>
            <input name="url" type="url" defaultValue={value?.documentUrl} />
          </Field>
          <label className="check">
            <input
              type="checkbox"
              checked={includeXml}
              onChange={(e) => setIncludeXml(e.target.checked)}
            />
            {tr("Prepare FatturaPA XML")}
          </label>
          {includeXml && (
            <>
              <Field label={tr("Recipient street address")}>
                <input
                  name="street"
                  maxLength={60}
                  defaultValue={value?.xml?.recipientAddress.street}
                  required
                />
              </Field>
              <Field label={tr("Postal code")}>
                <input
                  name="zip"
                  pattern="[0-9]{5}"
                  defaultValue={value?.xml?.recipientAddress.zip}
                  required
                />
              </Field>
              <Field label={tr("Municipality")}>
                <input
                  name="city"
                  maxLength={60}
                  defaultValue={value?.xml?.recipientAddress.city}
                  required
                />
              </Field>
              <Field label={tr("Province (two letters)")}>
                <input
                  name="province"
                  pattern="[A-Za-z]{2}"
                  defaultValue={value?.xml?.recipientAddress.province}
                  required
                />
              </Field>
              <Field label={tr("Recipient VAT number")}>
                <input
                  name="vatId"
                  pattern="([Ii][Tt])?[0-9]{11}"
                  defaultValue={value?.xml?.vatId}
                />
              </Field>
              <Field label={tr("Recipient code")}>
                <input
                  name="recipientCode"
                  pattern="[A-Za-z0-9]{7}"
                  defaultValue={value?.xml?.recipientCode ?? "0000000"}
                  required
                />
              </Field>
              <Field label={tr("VAT rate (%)")}>
                <input
                  name="rate"
                  type="number"
                  min="0"
                  max="100"
                  step=".01"
                  defaultValue={value?.xml?.rate}
                  required
                />
              </Field>
              <Field label={tr("VAT nature code (zero-rate lines)")}>
                <input
                  name="nature"
                  maxLength={4}
                  placeholder="N4"
                  defaultValue={value?.xml?.nature}
                />
              </Field>
              <Field label={tr("Transmission sequence")}>
                <input
                  name="sequence"
                  pattern="[A-Za-z0-9]{1,5}"
                  defaultValue={value?.xml?.sequence}
                  required
                />
              </Field>
              <Field label={tr("Invoice line description")} wide>
                <input
                  name="description"
                  maxLength={200}
                  defaultValue={value?.xml?.description}
                  required
                />
              </Field>
            </>
          )}
        </div>
        <ErrorText error={error} />
        <footer className="dialog-actions">
          <Button type="submit" disabled={busy}>
            {busy ? tr("Saving…") : tr("Save invoice record")}
          </Button>
        </footer>
      </form>
    </Dialog>
  );
}

function SettlementEditor({
  school,
  mutate,
  onClose,
}: {
  school: Snapshot;
  mutate: Mutate;
  onClose: () => void;
}) {
  const { tr } = useUi();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [id, setId] = useState("");
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const paymentId = id || crypto.randomUUID();
    setId(paymentId);
    try {
      await mutate({
        type: "instructor-payment",
        payment: {
          id: paymentId,
          instructorId: String(form.get("instructor")),
          date: String(form.get("date")),
          kind: form.get("kind") === "Advance" ? "Advance" : "Settlement",
          cents: Math.round(Number(form.get("amount")) * 100),
          reference: String(form.get("reference")),
        },
      });
      onClose();
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog title={tr("Record instructor payment")} onClose={onClose} drawer>
      <form className="dialog-form" onSubmit={save}>
        <div className="form-grid">
          <Field label={tr("Instructor")}>
            <select name="instructor" required>
              {school.instructors.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={tr("Type")}>
            <select name="kind">
              {["Advance", "Settlement"].map(labelOption)}
            </select>
          </Field>
          <Field label={tr("Date")}>
            <input
              name="date"
              type="date"
              defaultValue={paymentDay(school)}
              required
            />
          </Field>
          <Field label={tr("Amount (€)")}>
            <input
              name="amount"
              type="number"
              min=".01"
              max="100000"
              step=".01"
              required
            />
          </Field>
          <Field label={tr("Payment reference")} wide>
            <input name="reference" maxLength={160} required />
          </Field>
        </div>
        <ErrorText error={error} />
        <footer className="dialog-actions">
          <Button type="submit" disabled={busy}>
            {tr("Save payment")}
          </Button>
        </footer>
      </form>
    </Dialog>
  );
}

function FiscalReferenceEditor({
  payment,
  mutate,
  onClose,
}: {
  payment: { id: string; reference?: string };
  mutate: Mutate;
  onClose: () => void;
}) {
  const { tr } = useUi();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Dialog title={tr("Link fiscal document")} onClose={onClose}>
      <form
        className="dialog-form stack"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          try {
            const reference = String(
              new FormData(event.currentTarget).get("reference"),
            );
            await mutate({
              type: "fiscal-reference",
              paymentId: payment.id,
              reference,
            });
            onClose();
          } catch (error) {
            setError(errorMessage(error));
          } finally {
            setBusy(false);
          }
        }}
      >
        <p>
          {tr(
            "Enter the document number issued by your fiscal register or the Agenzia delle Entrate portal.",
          )}
        </p>
        <a
          className="text-link"
          href="https://ivaservizi.agenziaentrate.gov.it/ser/documenticommercialionline/nonauth.html"
          target="_blank"
          rel="noreferrer"
        >
          {tr("Open Documento Commerciale online")}
        </a>
        <Field label={tr("Fiscal document reference")}>
          <input
            name="reference"
            required
            maxLength={160}
            defaultValue={payment.reference}
          />
        </Field>
        <ErrorText error={error} />
        <footer className="dialog-actions">
          <Button type="submit" disabled={busy}>
            {tr("Save reference")}
          </Button>
        </footer>
      </form>
    </Dialog>
  );
}
