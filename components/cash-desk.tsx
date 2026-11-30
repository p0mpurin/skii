"use client";
import { useMemo, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Calculator,
  Lock,
  Plus,
  Wallet,
} from "lucide-react";
import { useUi } from "@/components/app-language";
import {
  accountCredit,
  deskMethods,
  euro,
  formatDay,
  paymentDay,
  type CashEntry,
  type DeskMethod,
  type Snapshot,
} from "@/lib/model";
import { shiftSummary, takingsRows } from "@/lib/takings";
import { errorMessage, type Mutate } from "@/lib/client";
import { Button, Dialog, ErrorText, Field, Searchbox, cn } from "./ui";
import { TakingsRegister, type CashViewer } from "./takings-register";

const romeClock = (at: string) =>
  at
    ? new Intl.DateTimeFormat("en-GB", {
        timeZone: "Europe/Rome",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).format(new Date(at))
    : "";
const toCents = (value: string) =>
  Math.round(Number(value.replace(",", ".")) * 100);

/**
 * The front desk's own cash: what this person took in their open shift, quick
 * cash entries and account credit, the end-of-shift count, and their register.
 */
export function CashDesk({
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
  const today = paymentDay(school);
  const [operator, setOperator] = useState(viewer.name);
  const [dialog, setDialog] = useState<
    "entry" | "credit" | "third" | "close" | null
  >(null);
  const shift = useMemo(
    () => shiftSummary(school, operator, today),
    [school, operator, today],
  );
  const staff = useMemo(
    () =>
      [
        ...new Set(
          takingsRows(school, today, today)
            .map((row) => row.operator)
            .filter((name) => name && name !== "Online"),
        ),
        viewer.name,
      ].sort(),
    [school, today, viewer.name],
  );
  const expectedTotal = deskMethods.reduce(
    (sum, m) => sum + shift.expected[m],
    0,
  );
  const mine = operator === viewer.name;
  return (
    <>
      <header className="page-heading">
        <div>
          <h1>{tr("Cash desk")}</h1>
          <p>
            {mine
              ? tr("Your takings, entries and shift close for today.")
              : tr("Takings and shift close for {name}.", {
                  name: operator,
                })}{" "}
            {formatDay(
              today,
              { weekday: "long", day: "numeric", month: "long" },
              language,
            )}
          </p>
        </div>
        <div className="heading-actions">
          {viewer.manager && (
            <select
              aria-label={tr("Staff")}
              value={operator}
              onChange={(e) => setOperator(e.target.value)}
            >
              {[...new Set(staff)].map((name) => (
                <option key={name} value={name}>
                  {name === viewer.name ? tr("{name} (you)", { name }) : name}
                </option>
              ))}
            </select>
          )}
          {mine && (
            <>
              <Button variant="outline" onClick={() => setDialog("credit")}>
                <Wallet size={16} aria-hidden /> {tr("Account credit")}
              </Button>
              <Button variant="outline" onClick={() => setDialog("third")}>
                <ArrowUpRight size={16} aria-hidden />{" "}
                {tr("Third-party collection")}
              </Button>
              <Button variant="outline" onClick={() => setDialog("entry")}>
                <Plus size={16} aria-hidden /> {tr("Cash entry")}
              </Button>
            </>
          )}
          {(mine || viewer.manager) && (
            <Button onClick={() => setDialog("close")}>
              <Lock size={16} aria-hidden /> {tr("Close shift")}
            </Button>
          )}
        </div>
      </header>
      <section className="cash-shift panel" aria-label={tr("Open shift")}>
        <div className="cash-shift-head">
          <span className="tile-icon blue">
            <Calculator size={17} aria-hidden />
          </span>
          <div>
            <strong>{tr("Open shift")}</strong>
            <small>
              {shift.since
                ? tr("Since {time}", { time: romeClock(shift.since) })
                : tr("Since the start of the day")}{" "}
              · {tr("{count} records", { count: shift.rows.length })}
            </small>
          </div>
        </div>
        <dl className="cash-expected">
          {deskMethods.map((m) => (
            <div key={m}>
              <dt>{tr("Expected · {method}", { method: tr(m) })}</dt>
              <dd>{euro(shift.expected[m], language)}</dd>
            </div>
          ))}
          <div>
            <dt>{tr("School")}</dt>
            <dd>{euro(shift.school, language)}</dd>
          </div>
          <div>
            <dt>{tr("Third-party")}</dt>
            <dd>{euro(shift.thirdParty, language)}</dd>
          </div>
          <div className="cash-expected-total">
            <dt>{tr("Total in hand")}</dt>
            <dd>{euro(expectedTotal, language)}</dd>
          </div>
        </dl>
        {shift.closes.length > 0 && (
          <ul className="cash-closes">
            {shift.closes.map((close) => {
              const difference = deskMethods.reduce(
                (sum, m) => sum + close.counted[m] - close.expected[m],
                0,
              );
              return (
                <li key={close.id}>
                  <Lock size={13} aria-hidden />
                  {tr("Closed at {time} by {name}", {
                    time: romeClock(close.closedAt),
                    name: close.closedBy,
                  })}
                  <span
                    className={cn(
                      "cash-difference",
                      difference < 0 && "short",
                      difference > 0 && "over",
                    )}
                  >
                    {difference
                      ? tr("Difference {amount}", {
                          amount: euro(difference, language),
                        })
                      : tr("Balanced")}
                  </span>
                  {close.note && <small>{close.note}</small>}
                </li>
              );
            })}
          </ul>
        )}
        <p className="muted cash-tip">
          {tr(
            "Check your cash every hour or so: corrections are easy while you still remember the sale.",
          )}
        </p>
      </section>
      <section className="panel table-panel">
        <header className="panel-header">
          <div>
            <h2>
              {mine
                ? tr("My takings")
                : tr("Takings of {name}", { name: operator })}
            </h2>
            <p>{tr("Newest first. Select a column to sort.")}</p>
          </div>
        </header>
        <TakingsRegister
          key={operator}
          school={school}
          onOpen={onOpen}
          mutate={mutate}
          viewer={viewer}
          operator={operator}
        />
      </section>
      {(dialog === "entry" || dialog === "credit" || dialog === "third") && (
        <EntryDialog
          school={school}
          mutate={mutate}
          kind={dialog}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "close" && (
        <CloseShift
          operator={operator}
          expected={shift.expected}
          mutate={mutate}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  );
}

function EntryDialog({
  school,
  mutate,
  kind,
  onClose,
}: {
  school: Snapshot;
  mutate: Mutate;
  kind: "entry" | "credit" | "third";
  onClose: () => void;
}) {
  const { tr, language } = useUi();
  const [direction, setDirection] = useState<"in" | "out">("in");
  const [query, setQuery] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const services = (school.settings.services ?? []).filter((s) => s.active);
  const [serviceId, setServiceId] = useState(services[0]?.id ?? "");
  const service = services.find((s) => s.id === serviceId);
  const [amount, setAmount] = useState(
    kind === "third" && service ? String(service.price / 100) : "",
  );
  const customer = school.customers.find((c) => c.id === customerId);
  const credit = customer ? accountCredit(school, customer.id) : 0;
  const matches = query.trim()
    ? school.customers
        .filter((c) =>
          (c.name + " " + c.email + " " + (c.taxCode ?? ""))
            .toLowerCase()
            .includes(query.toLowerCase()),
        )
        .slice(0, 6)
    : [];
  const title =
    kind === "credit"
      ? tr("Account credit")
      : kind === "third"
        ? tr("Third-party collection")
        : tr("Cash entry");
  const subtitle =
    kind === "credit"
      ? tr("Money a customer leaves with the school, or a return of it.")
      : kind === "third"
        ? tr("Rental, transport or kindergarten collected for a partner.")
        : tr(
            "Anything not linked to a booking, such as a small sale or an expense.",
          );
  return (
    <Dialog title={title} subtitle={subtitle} onClose={onClose}>
      <form
        className="dialog-form"
        onSubmit={async (event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const read = (name: string) => String(data.get(name) ?? "");
          setBusy(true);
          setError("");
          try {
            const entryKind: CashEntry["kind"] =
              kind === "credit"
                ? direction === "in"
                  ? "Account credit"
                  : "Credit return"
                : kind === "third"
                  ? "Third-party"
                  : "Cash entry";
            await mutate({
              type: "cash-entry",
              entry: {
                id: crypto.randomUUID(),
                kind: entryKind,
                cents: toCents(amount),
                out: kind !== "credit" && direction === "out",
                method: read("method") as DeskMethod,
                description: read("description"),
                customerId: customerId || undefined,
                serviceId: kind === "third" ? serviceId : undefined,
              },
            });
            onClose();
          } catch (err) {
            setError(errorMessage(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="segmented" role="group" aria-label={tr("Direction")}>
          {(["in", "out"] as const).map((value) => (
            <button
              type="button"
              key={value}
              aria-pressed={direction === value}
              className={direction === value ? "selected" : ""}
              onClick={() => setDirection(value)}
            >
              {value === "in" ? (
                <ArrowDownLeft size={14} aria-hidden />
              ) : (
                <ArrowUpRight size={14} aria-hidden />
              )}{" "}
              {kind === "credit"
                ? tr(value === "in" ? "Money received" : "Money returned")
                : tr(value === "in" ? "Money in" : "Money out")}
            </button>
          ))}
        </div>
        {(kind === "credit" || kind === "third") && (
          <Field label={tr("Customer")}>
            {customer ? (
              <div className="cash-customer">
                <strong>{customer.name}</strong>
                <small>
                  {customer.email}
                  {kind === "credit" &&
                    " · " +
                      tr("Available credit {amount}", {
                        amount: euro(credit, language),
                      })}
                </small>
                <Button
                  variant="ghost"
                  size="small"
                  onClick={() => setCustomerId("")}
                >
                  {tr("Change")}
                </Button>
              </div>
            ) : (
              <>
                <Searchbox
                  value={query}
                  onChange={setQuery}
                  placeholder={tr("Search name, email or codice fiscale…")}
                />
                {matches.map((c) => (
                  <button
                    type="button"
                    key={c.id}
                    className="customer-match"
                    onClick={() => setCustomerId(c.id)}
                  >
                    <strong>{c.name}</strong>
                    <small>{c.email}</small>
                  </button>
                ))}
              </>
            )}
          </Field>
        )}
        {kind === "third" && (
          <Field label={tr("Service")}>
            <select
              value={serviceId}
              required
              onChange={(e) => {
                setServiceId(e.target.value);
                const next = services.find((s) => s.id === e.target.value);
                if (next) setAmount(String(next.price / 100));
              }}
            >
              {services.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} · {s.provider}
                </option>
              ))}
            </select>
          </Field>
        )}
        <div className="form-grid">
          <Field label={tr("Amount (€)")}>
            <input
              required
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </Field>
          <Field label={tr("Paid with")}>
            <select name="method" defaultValue="Cash">
              {deskMethods.map((m) => (
                <option key={m} value={m}>
                  {tr(m)}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label={tr("Description")}>
          <input
            name="description"
            maxLength={160}
            required={kind === "entry"}
            placeholder={
              kind === "entry"
                ? tr("e.g. school beanie")
                : kind === "credit"
                  ? tr("e.g. family lessons later this week")
                  : ""
            }
          />
        </Field>
        <ErrorText error={error} />
        <footer className="dialog-actions">
          <Button variant="ghost" onClick={onClose}>
            {tr("Cancel")}
          </Button>
          <Button
            type="submit"
            disabled={
              busy ||
              !(toCents(amount) > 0) ||
              (kind === "credit" && !customerId) ||
              (kind === "third" && !serviceId)
            }
          >
            {busy ? tr("Saving…") : tr("Record")}
          </Button>
        </footer>
      </form>
    </Dialog>
  );
}

function CloseShift({
  operator,
  expected,
  mutate,
  onClose,
}: {
  operator: string;
  expected: Record<DeskMethod, number>;
  mutate: Mutate;
  onClose: () => void;
}) {
  const { tr, language } = useUi();
  const [counted, setCounted] = useState<Record<DeskMethod, string>>({
    Cash: "",
    Card: (expected.Card / 100).toFixed(2),
    "Bank transfer": (expected["Bank transfer"] / 100).toFixed(2),
  });
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const cents = (m: DeskMethod) =>
    counted[m].trim() === "" ? NaN : toCents(counted[m]);
  const ready = deskMethods.every((m) => Number.isFinite(cents(m)));
  const difference = ready
    ? deskMethods.reduce((sum, m) => sum + cents(m) - expected[m], 0)
    : 0;
  return (
    <Dialog
      title={tr("Close shift")}
      subtitle={tr(
        "Count the drawer for {name} and compare it with the register.",
        {
          name: operator,
        },
      )}
      onClose={onClose}
    >
      <form
        className="dialog-form"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          try {
            await mutate({
              type: "close-shift",
              id: crypto.randomUUID(),
              operator,
              counted: {
                Cash: cents("Cash"),
                Card: cents("Card"),
                "Bank transfer": cents("Bank transfer"),
              },
              note,
            });
            onClose();
          } catch (err) {
            setError(errorMessage(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <table className="cash-count">
          <thead>
            <tr>
              <th>{tr("Payment method")}</th>
              <th className="align-right">{tr("Register")}</th>
              <th className="align-right">{tr("Counted")}</th>
              <th className="align-right">{tr("Difference")}</th>
            </tr>
          </thead>
          <tbody>
            {deskMethods.map((m) => {
              const diff = Number.isFinite(cents(m))
                ? cents(m) - expected[m]
                : null;
              return (
                <tr key={m}>
                  <td>{tr(m)}</td>
                  <td className="align-right">{euro(expected[m], language)}</td>
                  <td className="align-right">
                    <input
                      required
                      inputMode="decimal"
                      aria-label={tr("Counted · {method}", { method: tr(m) })}
                      value={counted[m]}
                      onChange={(e) =>
                        setCounted({ ...counted, [m]: e.target.value })
                      }
                    />
                  </td>
                  <td
                    className={cn(
                      "align-right cash-difference",
                      diff !== null && diff < 0 && "short",
                      diff !== null && diff > 0 && "over",
                    )}
                  >
                    {diff === null ? "—" : euro(diff, language)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <Field
          label={
            difference
              ? tr("Explain the difference (required)")
              : tr("Note (optional)")
          }
        >
          <textarea
            rows={2}
            required={!!difference}
            minLength={difference ? 3 : 0}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
        <ErrorText error={error} />
        <footer className="dialog-actions">
          <div>
            <small>{tr("Difference")}</small>
            <strong
              className={cn(
                "cash-difference",
                difference < 0 && "short",
                difference > 0 && "over",
              )}
            >
              {euro(difference, language)}
            </strong>
          </div>
          <Button type="submit" disabled={busy || !ready}>
            <Lock size={15} aria-hidden />{" "}
            {busy ? tr("Saving…") : tr("Close shift")}
          </Button>
        </footer>
      </form>
    </Dialog>
  );
}
