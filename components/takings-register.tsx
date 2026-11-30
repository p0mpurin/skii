"use client";
import { useMemo, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  Printer,
  Scale,
} from "lucide-react";
import { useUi } from "@/components/app-language";
import {
  disciplines,
  euro,
  formatDay,
  paymentDay,
  shiftDate,
  type Snapshot,
} from "@/lib/model";
import {
  filterTakings,
  takingsMethods,
  takingsRows,
  takingsTotals,
  type TakingsFilter,
  type TakingsRow,
} from "@/lib/takings";
import { Button, Empty, Pager, Searchbox, cn, exportFile } from "./ui";

const PAGE = 200;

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

export function TakingsRegister({
  school,
  onOpen,
}: {
  school: Snapshot;
  onOpen: (id: string) => void;
}) {
  const { tr, language } = useUi();
  const today = paymentDay(school);
  const [period, setPeriod] = useState(false);
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [filter, setFilter] = useState<Omit<TakingsFilter, "from" | "to">>({});
  const [legal, setLegal] = useState(false);
  const [page, setPage] = useState(0);
  const end = period ? (to < from ? from : to) : from;

  const all = useMemo(
    () => takingsRows(school, from, end),
    [school, from, end],
  );
  const rows = useMemo(
    () => filterTakings(all, { from, to: end, ...filter }),
    [all, filter, from, end],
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
  const dayLabel = (day: string) =>
    formatDay(
      day,
      { weekday: "short", day: "numeric", month: "short", year: "numeric" },
      language,
    );
  const rangeLabel =
    from === end ? dayLabel(from) : dayLabel(from) + " – " + dayLabel(end);

  function exportRows() {
    const italianStyle = language !== "en";
    const header = [
      "Date",
      "Time",
      "Type",
      "Payment method",
      "Amount EUR",
      "Customer",
      ...(legal ? ["Codice fiscale", "Address", "Town"] : []),
      "Booking",
      "Instructor / course",
      "Staff",
      "Channel",
      "Partner",
      "Document reference",
    ].map((title) => tr(title));
    const body = rows.map((row) => [
      row.date,
      row.time,
      tr(row.type),
      tr(row.method),
      row.cents / 100,
      row.customer,
      ...(legal ? [row.taxCode, row.street, row.town] : []),
      row.reservationId ?? "",
      row.lesson,
      row.operator,
      tr(row.channel),
      row.partner ?? "",
      row.reference,
    ]);
    const summary = [
      [],
      ...takingsMethods.map((method) => [
        tr(method),
        totals.byMethod.get(method)! / 100,
      ]),
      [tr("Refunds"), totals.refunds / 100],
      [tr("Total"), totals.total / 100],
    ];
    exportFile(
      "skioffice-takings-" + from + (end !== from ? "_" + end : "") + ".csv",
      spreadsheet(
        [header, ...body, ...(summary as (string | number)[][])],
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

  return (
    <div className="takings">
      <div className="takings-print-header" aria-hidden>
        <strong>{school.settings.legalName || school.settings.name}</strong>
        <span>
          {tr(legal ? "Register of takings" : "Daily takings")} · {rangeLabel}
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
          aria-label={tr("Type")}
          value={filter.type ?? ""}
          onChange={(e) =>
            set({ type: e.target.value as TakingsFilter["type"] })
          }
        >
          <option value="">{tr("All types")}</option>
          {["Private", "Group", "Gift voucher", "Refund"].map((type) => (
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
          {takingsMethods.map((method) => (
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
                <th>{tr(period ? "Date / time" : "Time")}</th>
                <th>{tr("Type")}</th>
                <th>{tr("Payment method")}</th>
                <th className="align-right">{tr("Amount")}</th>
                <th>{tr("Customer")}</th>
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
                <th>{tr("Document")}</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <Row
                  key={row.id}
                  row={row}
                  legal={legal}
                  period={period}
                  onOpen={onOpen}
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
      <footer className="takings-totals" aria-label={tr("Totals")}>
        <dl>
          {takingsMethods.map((method) => (
            <div key={method}>
              <dt>{tr(method)}</dt>
              <dd>{euro(totals.byMethod.get(method)!, language)}</dd>
            </div>
          ))}
          <div className="takings-refunds">
            <dt>{tr("Refunds")}</dt>
            <dd>{euro(totals.refunds, language)}</dd>
          </div>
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
    </div>
  );
}

function Row({
  row,
  legal,
  period,
  onOpen,
}: {
  row: TakingsRow;
  legal: boolean;
  period: boolean;
  onOpen: (id: string) => void;
}) {
  const { tr, language } = useUi();
  return (
    <tr className={cn(row.cents < 0 && "takings-refund")}>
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
      <td>{tr(row.type)}</td>
      <td>{tr(row.method)}</td>
      <td className="align-right takings-amount">
        {euro(row.cents, language)}
      </td>
      <td>
        <strong className="takings-customer">{row.customer}</strong>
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
      <td>{row.reference || "—"}</td>
    </tr>
  );
}
