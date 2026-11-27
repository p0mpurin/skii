"use client";
import { useState, type FormEvent } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowUpRight,
  Download,
  Euro,
  Percent,
  Wallet,
  Users,
  CalendarDays,
  Plus,
  X,
} from "lucide-react";
import {
  active,
  allocation,
  clock,
  euro,
  formatDay,
  languageNames,
  languages,
  minutes,
  sources,
  weekday,
  type Settings as SettingsData,
  type Snapshot,
} from "@/lib/model";
import { assignments } from "@/lib/rules";
import { capacity, ops, revenueSeries } from "@/lib/metrics";
import { errorMessage, type Mutate } from "@/lib/client";
import {
  Button,
  Empty,
  ErrorText,
  Field,
  Pager,
  exportFile,
  labelOption,
} from "./ui";
import { Checks } from "./people";

function SmallMetric({
  name,
  value,
  icon: Icon,
}: {
  name: string;
  value: string | number;
  icon: typeof Euro;
}) {
  return (
    <article className="metric-card">
      <span className="tile-icon blue">
        <Icon size={18} />
      </span>
      <p>{name}</p>
      <strong>{value}</strong>
    </article>
  );
}
function breakdown(s: Snapshot, transactions: Snapshot["payments"]) {
  const privateNet = transactions
    .filter(
      (p) => !s.reservations.find((r) => r.id === p.reservationId)?.courseId,
    )
    .reduce((n, p) => n + p.cents, 0);
  const net = transactions.reduce((n, p) => n + p.cents, 0);
  const instructor = new Map<string, number>();
  for (const p of transactions) {
    const r = s.reservations.find((r) => r.id === p.reservationId);
    const id = r ? allocation(s, r) : null;
    const name = s.instructors.find((i) => i.id === id)?.name ?? "Unassigned";
    instructor.set(name, (instructor.get(name) ?? 0) + p.cents);
  }
  return {
    net,
    privateNet,
    groupNet: net - privateNet,
    instructor: [...instructor.entries()].sort((a, b) => b[1] - a[1]),
  };
}
export function Finance({
  school,
  onOpen,
}: {
  school: Snapshot;
  onOpen: (id: string) => void;
}) {
  const [kind, setKind] = useState("");
  const [method, setMethod] = useState("");
  const [date, setDate] = useState("");
  const [page, setPage] = useState(0);
  const stats = breakdown(school, school.payments);
  const deposits = school.payments
    .filter((p) => p.kind === "Deposit")
    .reduce((n, p) => n + p.cents, 0);
  const refunds = -school.payments
    .filter((p) => p.kind === "Refund")
    .reduce((n, p) => n + p.cents, 0);
  const d = ops(school);
  const transactions = school.payments
    .filter(
      (p) =>
        (!kind || p.kind === kind) &&
        (!method || p.method === method) &&
        (!date || p.businessDate === date),
    )
    .toSorted(
      (a, b) =>
        b.businessDate.localeCompare(a.businessDate) ||
        b.at.localeCompare(a.at),
    );
  const size = 14,
    current = Math.min(
      page,
      Math.max(0, Math.ceil(transactions.length / size) - 1),
    );
  function download() {
    const csv = [
      "Date,Reservation,Transaction,Method,Currency,Amount",
      ...transactions.map((p) =>
        [
          p.businessDate,
          p.reservationId,
          p.kind,
          p.method,
          "EUR",
          (p.cents / 100).toFixed(2),
        ].join(","),
      ),
    ].join("\r\n");
    exportFile("piste-transactions.csv", csv, "text/csv;charset=utf-8");
  }
  return (
    <>
      <header className="page-heading">
        <div>
          <h1>Finance</h1>
          <p>Track transactions, outstanding balances and refunds.</p>
        </div>
        <Button variant="outline" onClick={download}>
          <Download size={16} /> Export CSV
        </Button>
      </header>
      <div className="metrics-grid">
        <SmallMetric
          name="Net revenue today"
          value={euro(d.revenue)}
          icon={Euro}
        />
        <SmallMetric
          name="Deposits received"
          value={euro(deposits)}
          icon={Wallet}
        />
        <SmallMetric
          name="Outstanding balances"
          value={euro(d.due)}
          icon={CalendarDays}
        />
        <SmallMetric
          name="Refunds issued"
          value={euro(refunds)}
          icon={ArrowUpRight}
        />
      </div>
      <div className="overview-panels equal">
        <section className="panel analytics-list">
          <header className="panel-header">
            <div>
              <h2>Revenue by course type</h2>
              <p>All recorded transactions</p>
            </div>
          </header>
          <div className="mini-row">
            <span>Private lessons</span>
            <strong>{euro(stats.privateNet)}</strong>
          </div>
          <div className="mini-row">
            <span>Group courses</span>
            <strong>{euro(stats.groupNet)}</strong>
          </div>
          <div className="mini-row">
            <span>Net total</span>
            <strong>{euro(stats.net)}</strong>
          </div>
        </section>
        <section className="panel analytics-list">
          <header className="panel-header">
            <div>
              <h2>Revenue by instructor</h2>
              <p>Attributed to the current lesson assignment</p>
            </div>
          </header>
          <div className="finance-instructors">
            {stats.instructor.map(([name, value]) => (
              <div className="mini-row" key={name}>
                <span>{name}</span>
                <strong>{euro(value)}</strong>
              </div>
            ))}
          </div>
        </section>
      </div>
      <section className="panel table-panel">
        <header className="panel-header">
          <div>
            <h2>Transactions</h2>
            <p>
              {school.demo ? "Demonstration ledger" : "Payments and refunds"} ·{" "}
              {transactions.length} records
            </p>
          </div>
        </header>
        <div className="table-filters">
          <select
            aria-label="Transaction type"
            value={kind}
            onChange={(e) => {
              setKind(e.target.value);
              setPage(0);
            }}
          >
            <option value="">All transactions</option>
            {["Deposit", "Payment", "Refund"].map(labelOption)}
          </select>
          <select
            aria-label="Payment method"
            value={method}
            onChange={(e) => {
              setMethod(e.target.value);
              setPage(0);
            }}
          >
            <option value="">All methods</option>
            {["Simulated card", "Card", "Cash", "Bank transfer"].map(
              labelOption,
            )}
          </select>
          <input
            aria-label="Transaction date"
            type="date"
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setPage(0);
            }}
          />
          {date && (
            <Button variant="ghost" onClick={() => setDate("")}>
              Clear date
            </Button>
          )}
        </div>
        {transactions.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Reservation</th>
                  <th>Customer</th>
                  <th>Transaction</th>
                  <th>Method</th>
                  <th className="align-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {transactions
                  .slice(current * size, (current + 1) * size)
                  .map((p) => {
                    const r = school.reservations.find(
                      (r) => r.id === p.reservationId,
                    );
                    return (
                      <tr key={p.id}>
                        <td>{formatDay(p.businessDate)}</td>
                        <td>
                          <button
                            className="text-link"
                            onClick={() => onOpen(p.reservationId)}
                          >
                            {p.reservationId}
                          </button>
                        </td>
                        <td>
                          {school.customers.find((c) => c.id === r?.customerId)
                            ?.name ?? "Guest"}
                        </td>
                        <td>{p.kind}</td>
                        <td>{p.method}</td>
                        <td className="align-right">
                          <strong>{euro(p.cents)}</strong>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="No matching transactions" />
        )}
        <Pager
          page={current}
          size={size}
          count={transactions.length}
          onChange={setPage}
        />
      </section>
    </>
  );
}
export function Analytics({ school }: { school: Snapshot }) {
  const [period, setPeriod] = useState(7);
  const all = school.reservations;
  const valid = all.filter(active);
  const d = ops(school);
  const course = capacity(school);
  const stats = breakdown(school, school.payments);
  const total = valid.reduce((n, r) => n + r.total, 0);
  const cancellation = all.length
    ? Math.round(
        (all.filter((r) => r.status === "Cancelled").length * 100) / all.length,
      )
    : 0;
  const channels = sources
    .map((name) => ({
      name,
      count: valid.filter((r) => r.source === name).length,
      revenue: school.payments
        .filter(
          (p) => all.find((r) => r.id === p.reservationId)?.source === name,
        )
        .reduce((n, p) => n + p.cents, 0),
    }))
    .sort((a, b) => b.count - a.count);
  const utilization = d.available
    .map((i) => {
      const shift = i.shifts.find(
        (s) => s.weekday === weekday(school.settings.demoDate),
      );
      const total = shift
        ? shift.end -
          shift.start -
          shift.breaks.reduce((n, b) => n + b.end - b.start, 0)
        : 0;
      const busy = assignments(school, i.id, school.settings.demoDate).reduce(
        (n, l) => n + l.duration,
        0,
      );
      return { name: i.name, total, busy };
    })
    .sort((a, b) => b.busy - a.busy);
  return (
    <>
      <header className="page-heading">
        <div>
          <h1>Analytics</h1>
          <p>Revenue, booking performance and instructor utilization.</p>
        </div>
        <select
          aria-label="Reporting window"
          value={period}
          onChange={(e) => setPeriod(Number(e.target.value))}
        >
          <option value={7}>Last 7 days</option>
          <option value={14}>Last 14 days</option>
          <option value={30}>Last 30 days</option>
        </select>
      </header>
      <div className="metrics-grid">
        <SmallMetric
          name="Average booking value"
          value={euro(valid.length ? Math.round(total / valid.length) : 0)}
          icon={Euro}
        />
        <SmallMetric
          name="Group course occupancy"
          value={course.percent + "%"}
          icon={Users}
        />
        <SmallMetric
          name="Cancellation rate"
          value={cancellation + "%"}
          icon={Percent}
        />
        <SmallMetric
          name="Outstanding balances"
          value={euro(d.due)}
          icon={Wallet}
        />
      </div>
      <div className="overview-panels">
        <section className="panel">
          <header className="panel-header">
            <div>
              <h2>Daily revenue</h2>
              <p>
                Current 7-day net revenue ·{" "}
                {euro(
                  revenueSeries(school, school.settings.demoDate, 7).reduce(
                    (n, d) => n + (d.private + d.group) * 100,
                    0,
                  ),
                )}
              </p>
            </div>
          </header>
          <div className="chart-legend">
            <span>
              <i className="legend-blue" /> Private lessons
            </span>
            <span>
              <i className="legend-sky" /> Group courses
            </span>
          </div>
          <div className="chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={revenueSeries(school, school.settings.demoDate, period)}
              >
                <CartesianGrid vertical={false} stroke="#eaf0f6" />
                <XAxis
                  dataKey="short"
                  tick={{ fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  width={53}
                  tick={{ fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => "€" + v}
                />
                <Tooltip formatter={(v) => euro(Number(v) * 100)} />
                <Bar
                  isAnimationActive={false}
                  dataKey="private"
                  stackId="a"
                  fill="#2871ed"
                  name="Private lessons"
                />
                <Bar
                  isAnimationActive={false}
                  dataKey="group"
                  stackId="a"
                  fill="#7cc2f8"
                  name="Group courses"
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
        <section className="panel analytics-list">
          <header className="panel-header">
            <div>
              <h2>Booking channels</h2>
              <p>Season reservations and net revenue</p>
            </div>
          </header>
          {channels.map((x) => (
            <div className="mini-row" key={x.name}>
              <span>
                <strong>{x.name}</strong>
                <small>{x.count} bookings</small>
              </span>
              <strong>{euro(x.revenue)}</strong>
            </div>
          ))}
        </section>
      </div>
      <div className="overview-panels equal">
        <section className="panel analytics-list">
          <header className="panel-header">
            <div>
              <h2>Instructor utilization</h2>
              <p>Scheduled teaching time vs. working hours</p>
            </div>
          </header>
          <div className="finance-instructors">
            {utilization.map((u) => (
              <div className="mini-row" key={u.name}>
                <span>{u.name}</span>
                <progress max={u.total || 1} value={u.busy} />
                <strong>
                  {u.total ? Math.round((u.busy / u.total) * 100) : 0}%
                </strong>
              </div>
            ))}
          </div>
        </section>
        <section className="panel analytics-list">
          <header className="panel-header">
            <div>
              <h2>Lesson performance</h2>
              <p>Active reservations and net revenue</p>
            </div>
          </header>
          <div className="mini-row">
            <span>
              Private lessons
              <small>{valid.filter((r) => !r.courseId).length} bookings</small>
            </span>
            <strong>{euro(stats.privateNet)}</strong>
          </div>
          <div className="mini-row">
            <span>
              Group courses
              <small>{valid.filter((r) => r.courseId).length} bookings</small>
            </span>
            <strong>{euro(stats.groupNet)}</strong>
          </div>
          <div className="mini-row">
            <span>Cancelled reservations</span>
            <strong>
              {all.filter((r) => r.status === "Cancelled").length}
            </strong>
          </div>
        </section>
      </div>
    </>
  );
}
export function Settings({
  school,
  mutate,
}: {
  school: Snapshot;
  mutate: Mutate;
}) {
  const s = school.settings;
  const [locations, setLocations] = useState(s.locations);
  const [roles, setRoles] = useState(s.roles);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const read = (key: string) => String(data.get(key) ?? "");
    setBusy(true);
    setError("");
    try {
      await mutate({
        type: "settings",
        settings: {
          name: read("name"),
          logoUrl: read("logo"),
          color: read("color"),
          email: read("email"),
          phone: read("phone"),
          open: minutes(read("open")),
          close: minutes(read("close")),
          deposit: Number(read("deposit")),
          weekendMarkup: Number(read("weekend")),
          cancellation: read("cancellation"),
          confirmation: read("confirmation") as SettingsData["confirmation"],
          storefrontTitle: read("title"),
          storefrontCopy: read("copy"),
          publicEnabled: !!data.get("publicEnabled"),
          demoDate: school.demo ? read("demoDate") : s.demoDate,
          locations,
          roles,
          languages: data.getAll("languages") as SettingsData["languages"],
        },
      });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <header className="page-heading">
        <div>
          <h1>School settings</h1>
          <p>Manage {s.name}, storefront branding and booking rules.</p>
        </div>
      </header>
      <form className="settings-grid" onSubmit={save}>
        <section className="panel settings-panel">
          <h2>School identity</h2>
          <div className="form-grid">
            <Field label="School name">
              <input name="name" required defaultValue={s.name} />
            </Field>
            <Field label="Logo URL (HTTPS)">
              <input name="logo" type="url" defaultValue={s.logoUrl} />
            </Field>
            <Field label="Contact email">
              <input
                name="email"
                required
                type="email"
                defaultValue={s.email}
              />
            </Field>
            <Field label="Contact phone">
              <input name="phone" defaultValue={s.phone} />
            </Field>
            <Field label="Brand color">
              <input name="color" type="color" defaultValue={s.color} />
            </Field>
          </div>
          <Checks
            title="Storefront languages"
            name="languages"
            options={[...languages]}
            labels={languageNames}
            checked={s.languages}
          />
        </section>
        <section className="panel settings-panel">
          <h2>Booking and pricing</h2>
          <div className="form-grid">
            <Field label="Opening time">
              <input
                name="open"
                required
                type="time"
                defaultValue={clock(s.open)}
              />
            </Field>
            <Field label="Closing time">
              <input
                name="close"
                required
                type="time"
                defaultValue={clock(s.close)}
              />
            </Field>
            <Field label="Deposit (%)">
              <input
                name="deposit"
                type="number"
                min={1}
                max={100}
                required
                defaultValue={s.deposit}
              />
            </Field>
            <Field label="Weekend price markup (%)">
              <input
                name="weekend"
                type="number"
                min={0}
                max={200}
                required
                defaultValue={s.weekendMarkup}
              />
            </Field>
            <Field label="Online confirmation mode" wide>
              <select name="confirmation" defaultValue={s.confirmation}>
                {["Confirm automatically", "Review online bookings"].map(
                  labelOption,
                )}
              </select>
            </Field>
            <Field label="Cancellation policy" wide>
              <textarea
                name="cancellation"
                rows={2}
                defaultValue={s.cancellation}
              />
            </Field>
          </div>
        </section>
        <section className="panel settings-panel">
          <div className="inline-heading">
            <h2>Locations & meeting points</h2>
            <Button
              variant="outline"
              size="small"
              onClick={() =>
                setLocations([
                  ...locations,
                  { id: crypto.randomUUID(), name: "", meetingPoint: "" },
                ])
              }
            >
              <Plus size={14} /> Add
            </Button>
          </div>
          {locations.map((l, i) => (
            <div className="settings-detail" key={l.id}>
              <div className="form-grid">
                <Field label="Location">
                  <input
                    required
                    value={l.name}
                    onChange={(e) =>
                      setLocations(
                        locations.map((x, n) =>
                          i === n ? { ...x, name: e.target.value } : x,
                        ),
                      )
                    }
                  />
                </Field>
                <Field label="Meeting point">
                  <input
                    required
                    value={l.meetingPoint}
                    onChange={(e) =>
                      setLocations(
                        locations.map((x, n) =>
                          i === n ? { ...x, meetingPoint: e.target.value } : x,
                        ),
                      )
                    }
                  />
                </Field>
              </div>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Remove location"
                onClick={() =>
                  setLocations(locations.filter((_, n) => i !== n))
                }
                disabled={locations.length <= 1}
              >
                <X size={16} />
              </Button>
            </div>
          ))}
        </section>
        <section className="panel settings-panel">
          <h2>Storefront</h2>
          <Field label="Hero title">
            <input name="title" required defaultValue={s.storefrontTitle} />
          </Field>
          <Field label="Hero description">
            <textarea name="copy" rows={3} defaultValue={s.storefrontCopy} />
          </Field>
          <label className="check">
            <input
              name="publicEnabled"
              type="checkbox"
              defaultChecked={s.publicEnabled}
            />{" "}
            Accept online bookings
          </label>
          {school.demo && (
            <Field label="Demonstration date">
              <input
                type="date"
                name="demoDate"
                required
                defaultValue={s.demoDate}
              />
            </Field>
          )}
        </section>
        <section className="panel settings-panel">
          <div className="inline-heading">
            <h2>Workspace roles</h2>
            <Button
              variant="outline"
              size="small"
              onClick={() =>
                setRoles([...roles, { name: "", role: "Scheduler" }])
              }
            >
              <Plus size={15} /> Add role
            </Button>
          </div>
          <p className="muted">Demo role directory</p>
          {roles.map((r, i) => (
            <div className="settings-detail" key={i}>
              <div className="form-grid">
                <Field label="Name">
                  <input
                    required
                    value={r.name}
                    onChange={(e) =>
                      setRoles(
                        roles.map((x, n) =>
                          i === n ? { ...x, name: e.target.value } : x,
                        ),
                      )
                    }
                  />
                </Field>
                <Field label="Role">
                  <select
                    value={r.role}
                    onChange={(e) =>
                      setRoles(
                        roles.map((x, n) =>
                          i === n
                            ? { ...x, role: e.target.value as typeof r.role }
                            : x,
                        ),
                      )
                    }
                  >
                    {["Owner", "Scheduler", "Finance"].map(labelOption)}
                  </select>
                </Field>
              </div>
              <Button
                size="icon"
                variant="ghost"
                aria-label="Remove role"
                onClick={() => setRoles(roles.filter((_, n) => i !== n))}
              >
                <X size={16} />
              </Button>
            </div>
          ))}
        </section>
        <div className="settings-submit">
          <ErrorText error={error} />
          <Button type="submit" disabled={busy}>
            {busy ? "Saving…" : "Save school settings"}
          </Button>
        </div>
      </form>
    </>
  );
}
