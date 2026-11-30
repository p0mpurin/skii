"use client";
import { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  History,
  Pencil,
  Printer,
  Scale,
  Trash2,
} from "lucide-react";
import { useUi } from "@/components/app-language";
import {
  deskMethods,
  disciplines,
  euro,
  formatDay,
  paymentDay,
  shiftDate,
  type DeskMethod,
  type Snapshot,
} from "@/lib/model";
import {
  filterTakings,
  sortTakings,
  takingsMethods,
  takingsRows,
  takingsTotals,
  takingsTypes,
  type TakingsFilter,
  type TakingsRow,
  type TakingsSort,
} from "@/lib/takings";
import { errorMessage, type Mutate } from "@/lib/client";
import {
  Button,
  Dialog,
  Empty,
  ErrorText,
  Field,
  Pager,
  Searchbox,
  cn,
  exportFile,
} from "./ui";

const PAGE = 200;

/** Who is looking at the register, and what they may correct. */
export type CashViewer = { name: string; manager: boolean };

/** Spreadsheet export that opens cleanly in Excel for the chosen language. */
function spreadsheet(rows: (string | number)[][], italianStyle: boolean) {
  const separator = italianStyle ? ";" : ",";
  return (
    "﻿" +
    rows
      .map((row) =>
        row
          .map((value) => {
            let cell =
              typeof value === "number"
                ? italianStyle
                  ? value.toFixed(2).replace(".", ",")
                  : value.toFixed(2)
                : value;
            if (/^[\s]*[=+\-@\t\r\n]/.test(cell) && typeof value === "string")
              cell = "'" + cell;
            return '"' + cell.replaceAll('"', '""') + '"';
          })
          .join(separator),
      )
      .join("\r\n")
  );
}

const rowTone = (row: TakingsRow) =>
  row.cents < 0
    ? "takings-refund"
    : row.type === "Account credit"
      ? "takings-credit"
      : row.type === "Cash entry"
        ? "takings-manual"
        : row.account === "Third-party"
          ? "takings-third"
          : "";

export function TakingsRegister({
  school,
  onOpen,
  mutate,
  viewer,
  operator,
}: {
  school: Snapshot;
  onOpen: (id: string) => void;
  mutate: Mutate;
  viewer: CashViewer;
  /** Lock the register to one staff member's takings (the cash desk). */
  operator?: string;
}) {
  const { tr, language } = useUi();
  const today = paymentDay(school);
  const [period, setPeriod] = useState(false);
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [filter, setFilter] = useState<Omit<TakingsFilter, "from" | "to">>({});
  const [sort, setSort] = useState<{ by: TakingsSort; descending: boolean }>({
    by: "time",
    descending: !!operator,
  });
  const [legal, setLegal] = useState(false);
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState<TakingsRow | null>(null);
  const end = period ? (to < from ? from : to) : from;

  const all = useMemo(
    () => takingsRows(school, from, end),
    [school, from, end],
  );
  const rows = useMemo(
    () =>
      sortTakings(
        filterTakings(all, {
          from,
          to: end,
          ...filter,
          ...(operator ? { operator } : {}),
        }),
        sort.by,
        sort.descending,
      ),
    [all, filter, from, end, operator, sort],
  );
  const totals = useMemo(() => takingsTotals(rows), [rows]);
  const operators = useMemo(
    () => [...new Set(all.map((row) => row.operator).filter(Boolean))].sort(),
    [all],
  );
  const partners = school.office.partners ?? [];
  const current = Math.min(
    page,
    Math.max(0, Math.ceil(rows.length / PAGE) - 1),
  );
  const visible = rows.slice(current * PAGE, (current + 1) * PAGE);
  const set = (patch: Partial<typeof filter>) => {
    setFilter((value) => ({ ...value, ...patch }));
    setPage(0);
  };
  const closes = school.office.shiftCloses ?? [];
  /** Same rule as the server: managers correct anything, staff their open shift. */
  const editable = (row: TakingsRow) =>
    row.source !== "gift" &&
    (deskMethods as string[]).includes(row.method) &&
    (viewer.manager ||
      (row.operator === viewer.name &&
        row.date === today &&
        !closes.some(
          (c) =>
            c.operator === viewer.name &&
            c.businessDate === row.date &&
            c.closedAt >= row.at,
        )));
  const dayLabel = (day: string) =>
    formatDay(
      day,
      { weekday: "short", day: "numeric", month: "short", year: "numeric" },
      language,
    );
  const rangeLabel =
    from === end ? dayLabel(from) : dayLabel(from) + " – " + dayLabel(end);
  const header = (by: TakingsSort, label: string, right = false) => (
    <th
      className={cn(right && "align-right")}
      aria-sort={
        sort.by === by
          ? sort.descending
            ? "descending"
            : "ascending"
          : undefined
      }
    >
      <button
        type="button"
        className="takings-sort"
        onClick={() =>
          setSort({
            by,
            descending: sort.by === by ? !sort.descending : by === "amount",
          })
        }
      >
        {tr(label)}
        {sort.by === by &&
          (sort.descending ? (
            <ArrowDown size={12} aria-hidden />
          ) : (
            <ArrowUp size={12} aria-hidden />
          ))}
      </button>
    </th>
  );

  function exportRows() {
    const italianStyle = language !== "en";
    const head = [
      "Date",
      "Time",
      "Type",
      "Register",
      "Payment method",
      "Amount EUR",
      "Discount EUR",
      "Customer",
      ...(legal ? ["Codice fiscale", "Address", "Town"] : []),
      "Booking",
      "Instructor / course",
      "Staff",
      "Channel",
      "Partner",
      "Notes",
      "Document reference",
      "Corrections",
    ].map((title) => tr(title));
    const body = rows.map((row) => [
      row.date,
      row.time,
      tr(row.type),
      tr(row.account === "School" ? "School" : "Third-party"),
      tr(row.method),
      row.cents / 100,
      row.discount / 100,
      row.customer,
      ...(legal ? [row.taxCode, row.street, row.town] : []),
      row.reservationId ?? "",
      row.lesson,
      row.operator,
      tr(row.channel),
      row.partner ?? "",
      row.note,
      row.reference,
      row.changes
        .map((c) => c.from + " → " + c.to + " (" + c.operator + ")")
        .join("; "),
    ]);
    const summary = [
      [],
      ...takingsMethods.map((method) => [
        tr(method),
        totals.byMethod.get(method)! / 100,
      ]),
      [tr("Refunds"), totals.refunds / 100],
      [tr("School"), totals.school / 100],
      [tr("Third-party"), totals.thirdParty / 100],
      [tr("Total"), totals.total / 100],
      [tr("Paid from account credit"), totals.fromCredit / 100],
      [tr("Discounts given"), totals.discounts / 100],
    ];
    exportFile(
      "skioffice-takings-" + from + (end !== from ? "_" + end : "") + ".csv",
      spreadsheet(
        [head, ...body, ...(summary as (string | number)[][])],
        italianStyle,
      ),
      "text/csv;charset=utf-8",
    );
  }

  function print() {
    document.body.classList.add("printing-takings");
    const done = () => {
      document.body.classList.remove("printing-takings");
      window.removeEventListener("afterprint", done);
    };
    window.addEventListener("afterprint", done);
    window.print();
  }

  async function remove(row: TakingsRow) {
    if (
      !window.confirm(
        tr("Remove this entry of {amount}? It stays in the audit log.", {
          amount: euro(row.cents, language),
        }),
      )
    )
      return;
    try {
      await mutate({ type: "delete-cash-entry", id: row.id });
    } catch (error) {
      window.alert(errorMessage(error));
    }
  }

  return (
    <div className="takings">
      <div className="takings-print-header" aria-hidden>
        <strong>{school.settings.legalName || school.settings.name}</strong>
        <span>
          {tr(legal ? "Register of takings" : "Daily takings")}
          {operator ? " · " + operator : ""} · {rangeLabel}
        </span>
      </div>
      <div className="takings-controls">
        <div className="takings-dates">
          {!period && (
            <Button
              variant="outline"
              size="icon"
              aria-label={tr("Previous day")}
              onClick={() => {
                setFrom(shiftDate(from, -1));
                setPage(0);
              }}
            >
              <ChevronLeft size={16} aria-hidden />
            </Button>
          )}
          <label className="finance-month">
            <CalendarDays size={15} aria-hidden />
            <input
              type="date"
              aria-label={tr(period ? "From" : "Day")}
              value={from}
              onChange={(e) => {
                if (e.target.value) setFrom(e.target.value);
                setPage(0);
              }}
            />
          </label>
          {period ? (
            <label className="finance-month">
              <span>{tr("to")}</span>
              <input
                type="date"
                aria-label={tr("To")}
                min={from}
                value={end}
                onChange={(e) => {
                  if (e.target.value) setTo(e.target.value);
                  setPage(0);
                }}
              />
            </label>
          ) : (
            <Button
              variant="outline"
              size="icon"
              aria-label={tr("Next day")}
              onClick={() => {
                setFrom(shiftDate(from, 1));
                setPage(0);
              }}
            >
              <ChevronRight size={16} aria-hidden />
            </Button>
          )}
          {!period && from !== today && (
            <Button variant="ghost" size="small" onClick={() => setFrom(today)}>
              {tr("Today")}
            </Button>
          )}
          <div
            className="segmented"
            role="group"
            aria-label={tr("Register range")}
          >
            {[false, true].map((value) => (
              <button
                type="button"
                key={String(value)}
                aria-pressed={period === value}
                className={period === value ? "selected" : ""}
                onClick={() => {
                  setPeriod(value);
                  setTo(from);
                  setPage(0);
                }}
              >
                {tr(value ? "Period" : "Day")}
              </button>
            ))}
          </div>
        </div>
        <div className="takings-actions">
          <label className="check">
            <input
              type="checkbox"
              checked={legal}
              onChange={(e) => setLegal(e.target.checked)}
            />{" "}
            <Scale size={14} aria-hidden /> {tr("Legal register columns")}
          </label>
          <Button variant="outline" onClick={print}>
            <Printer size={16} aria-hidden /> {tr("Print")}
          </Button>
          <Button
            variant="outline"
            onClick={exportRows}
            disabled={!rows.length}
          >
            <FileSpreadsheet size={16} aria-hidden /> {tr("Export to Excel")}
          </Button>
        </div>
      </div>
      <div className="takings-filters table-filters">
        <Searchbox
          value={filter.search ?? ""}
          onChange={(search) => set({ search })}
          placeholder={tr("Customer, booking or reference…")}
        />
        <select
          aria-label={tr("Register")}
          value={filter.account ?? ""}
          onChange={(e) =>
            set({ account: e.target.value as TakingsFilter["account"] })
          }
        >
          <option value="">{tr("School and third-party")}</option>
          <option value="School">{tr("School only")}</option>
          <option value="Third-party">{tr("Third-party only")}</option>
        </select>
        <select
          aria-label={tr("Type")}
          value={filter.type ?? ""}
          onChange={(e) =>
            set({ type: e.target.value as TakingsFilter["type"] })
          }
        >
          <option value="">{tr("All types")}</option>
          {takingsTypes.map((type) => (
            <option key={type} value={type}>
              {tr(type)}
            </option>
          ))}
        </select>
        <select
          aria-label={tr("Payment method")}
          value={filter.method ?? ""}
          onChange={(e) =>
            set({ method: e.target.value as TakingsFilter["method"] })
          }
        >
          <option value="">{tr("All payment methods")}</option>
          {[...takingsMethods, "Account credit"].map((method) => (
            <option key={method} value={method}>
              {tr(method)}
            </option>
          ))}
        </select>
        <select
          aria-label={tr("Sport")}
          value={filter.discipline ?? ""}
          onChange={(e) => set({ discipline: e.target.value })}
        >
          <option value="">{tr("All sports")}</option>
          {disciplines.map((sport) => (
            <option key={sport} value={sport}>
              {tr(sport)}
            </option>
          ))}
        </select>
        {!operator && (
          <select
            aria-label={tr("Staff")}
            value={filter.operator ?? ""}
            onChange={(e) => set({ operator: e.target.value })}
          >
            <option value="">{tr("All staff")}</option>
            {operators.map((name) => (
              <option key={name} value={name}>
                {name === "Online" ? tr("Online") : name}
              </option>
            ))}
          </select>
        )}
        <select
          aria-label={tr("Channel")}
          value={filter.channel ?? ""}
          onChange={(e) => set({ channel: e.target.value })}
        >
          <option value="">{tr("All channels")}</option>
          <option value="Desk">{tr("Desk")}</option>
          <option value="Online">{tr("Online")}</option>
          <option value="Partner">{tr("All partners")}</option>
          <option value="exclude-partners">{tr("Exclude partners")}</option>
          {partners.map((partner) => (
            <option key={partner.id} value={partner.id}>
              {tr("Partner")}: {partner.name}
            </option>
          ))}
        </select>
      </div>
      {rows.length ? (
        <div className="table-scroll takings-table">
          <table>
            <thead>
              <tr>
                {header("time", period ? "Date / time" : "Time")}
                <th>{tr("Type")}</th>
                <th>{tr("Payment method")}</th>
                {header("amount", "Amount", true)}
                <th className="align-right">{tr("Discount")}</th>
                {header("customer", "Customer")}
                {legal && (
                  <>
                    <th>{tr("Codice fiscale")}</th>
                    <th>{tr("Address")}</th>
                  </>
                )}
                <th>{tr("Booking")}</th>
                <th>{tr("Instructor / course")}</th>
                <th>{tr("Staff")}</th>
                <th>{tr("Channel")}</th>
                <th>{tr("Notes")}</th>
                <th>{tr("Document")}</th>
                <th>
                  <span className="sr-only">{tr("Actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <Row
                  key={row.source + row.id}
                  row={row}
                  legal={legal}
                  period={period}
                  onOpen={onOpen}
                  canEdit={editable(row)}
                  canRemove={
                    row.source === "entry" &&
                    !row.reservationId &&
                    editable(row)
                  }
                  onEdit={() => setEditing(row)}
                  onRemove={() => void remove(row)}
                />
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty title={tr("No takings in this view")}>
          {tr("Choose another day or clear the filters.")}
        </Empty>
      )}
      {rows.length > PAGE && (
        <div className="takings-pager">
          <Pager
            page={current}
            count={rows.length}
            size={PAGE}
            onChange={setPage}
          />
        </div>
      )}
      <div className="takings-legend" aria-hidden>
        <span className="takings-sale">{tr("Lesson sale")}</span>
        <span className="takings-credit">{tr("Account credit")}</span>
        <span className="takings-manual">{tr("Cash entry")}</span>
        <span className="takings-third">{tr("Third-party")}</span>
        <span className="takings-refund">{tr("Refund or money out")}</span>
      </div>
      <footer className="takings-totals" aria-label={tr("Totals")}>
        <dl>
          {takingsMethods.map((method) => (
            <div key={method}>
              <dt>{tr(method)}</dt>
              <dd>{euro(totals.byMethod.get(method)!, language)}</dd>
            </div>
          ))}
          <div className="takings-refunds">
            <dt>{tr("Refunds and money out")}</dt>
            <dd>{euro(totals.refunds, language)}</dd>
          </div>
          <div>
            <dt>{tr("School")}</dt>
            <dd>{euro(totals.school, language)}</dd>
          </div>
          <div>
            <dt>{tr("Third-party")}</dt>
            <dd>{euro(totals.thirdParty, language)}</dd>
          </div>
          {!!totals.fromCredit && (
            <div>
              <dt>{tr("Paid from account credit")}</dt>
              <dd>{euro(totals.fromCredit, language)}</dd>
            </div>
          )}
          {!!totals.discounts && (
            <div>
              <dt>{tr("Discounts given")}</dt>
              <dd>{euro(totals.discounts, language)}</dd>
            </div>
          )}
        </dl>
        <div className="takings-grand">
          <span>
            {tr("{count} records", { count: totals.count })} · {rangeLabel}
          </span>
          <strong>
            <small>{tr("Total")}</small> {euro(totals.total, language)}
          </strong>
        </div>
      </footer>
      {editing && (
        <MethodEditor
          row={editing}
          mutate={mutate}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function Row({
  row,
  legal,
  period,
  onOpen,
  canEdit,
  canRemove,
  onEdit,
  onRemove,
}: {
  row: TakingsRow;
  legal: boolean;
  period: boolean;
  onOpen: (id: string) => void;
  canEdit: boolean;
  canRemove: boolean;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const { tr, language } = useUi();
  const corrections = row.changes
    .map((c) => tr(c.from) + " → " + tr(c.to) + " · " + c.operator)
    .join("\n");
  return (
    <tr className={rowTone(row)}>
      <td className="takings-time">
        {period && (
          <small>
            {formatDay(
              row.date,
              { day: "2-digit", month: "2-digit" },
              language,
            )}
          </small>
        )}
        {row.time || "—"}
      </td>
      <td>
        {tr(row.type)}
        {row.account === "Third-party" && row.type !== "Third-party" && (
          <small>{tr("Third-party")}</small>
        )}
      </td>
      <td>
        {tr(row.method)}
        {!!row.changes.length && (
          <small className="takings-edited" title={corrections}>
            <History size={11} aria-hidden /> {tr("corrected")}
          </small>
        )}
      </td>
      <td className="align-right takings-amount">
        {euro(row.cents, language)}
      </td>
      <td className="align-right takings-discount">
        {row.discount ? euro(row.discount, language) : ""}
      </td>
      <td>
        <strong className="takings-customer">{row.customer || "—"}</strong>
      </td>
      {legal && (
        <>
          <td>{row.taxCode || "—"}</td>
          <td>
            {row.street || row.town ? (
              <>
                {row.street}
                <small>{row.town}</small>
              </>
            ) : (
              "—"
            )}
          </td>
        </>
      )}
      <td>
        {row.reservationId ? (
          <button
            className="text-link"
            onClick={() => onOpen(row.reservationId!)}
          >
            {row.reservationId}
          </button>
        ) : (
          "—"
        )}
      </td>
      <td>{row.lesson || "—"}</td>
      <td>{row.operator === "Online" ? tr("Online") : row.operator || "—"}</td>
      <td>
        {row.channel === "Partner" ? (
          <>
            {tr("Partner")}
            <small>{row.partner}</small>
          </>
        ) : (
          tr(row.channel)
        )}
      </td>
      <td className="takings-note" title={row.note}>
        {row.note || "—"}
      </td>
      <td>{row.reference || "—"}</td>
      <td className="takings-row-actions">
        {canEdit && (
          <Button
            variant="ghost"
            size="icon"
            aria-label={tr("Change payment method")}
            title={tr("Change payment method")}
            onClick={onEdit}
          >
            <Pencil size={14} aria-hidden />
          </Button>
        )}
        {canRemove && (
          <Button
            variant="ghost"
            size="icon"
            aria-label={tr("Remove entry")}
            title={tr("Remove entry")}
            onClick={onRemove}
          >
            <Trash2 size={14} aria-hidden />
          </Button>
        )}
      </td>
    </tr>
  );
}

function MethodEditor({
  row,
  mutate,
  onClose,
}: {
  row: TakingsRow;
  mutate: Mutate;
  onClose: () => void;
}) {
  const { tr, language } = useUi();
  const [method, setMethod] = useState<DeskMethod>(row.method as DeskMethod);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Dialog
      title={tr("Change payment method")}
      subtitle={
        euro(row.cents, language) +
        " · " +
        (row.customer || tr(row.type)) +
        " · " +
        row.time
      }
      onClose={onClose}
    >
      <form
        className="dialog-form"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          try {
            await mutate({ type: "payment-method", id: row.id, method });
            onClose();
          } catch (err) {
            setError(errorMessage(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label={tr("Paid with")}>
          <select
            value={method}
            onChange={(e) => setMethod(e.target.value as DeskMethod)}
          >
            {deskMethods.map((item) => (
              <option key={item} value={item}>
                {tr(item)}
              </option>
            ))}
          </select>
        </Field>
        {row.reservationId && (
          <p className="muted">
            {tr(
              "Extras sold in the same sale change together with the lesson.",
            )}
          </p>
        )}
        {!!row.changes.length && (
          <ul className="takings-history">
            {row.changes.map((c, n) => (
              <li key={n}>
                {new Intl.DateTimeFormat(
                  language === "en" ? "en-GB" : language,
                  {
                    timeZone: "Europe/Rome",
                    day: "2-digit",
                    month: "2-digit",
                    hour: "2-digit",
                    minute: "2-digit",
                  },
                ).format(new Date(c.at))}{" "}
                · {tr(c.from)} → {tr(c.to)} · {c.operator}
              </li>
            ))}
          </ul>
        )}
        <ErrorText error={error} />
        <footer className="dialog-actions">
          <Button variant="ghost" onClick={onClose}>
            {tr("Cancel")}
          </Button>
          <Button type="submit" disabled={busy || method === row.method}>
            {busy ? tr("Saving…") : tr("Save correction")}
          </Button>
        </footer>
      </form>
    </Dialog>
  );
}
