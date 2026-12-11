"use client";
import { useUi } from "@/components/app-language";
import { useMemo, useState } from "react";
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  ChevronDown,
  Clock3,
  Euro,
  Users,
  TriangleAlert,
  Check,
  Plus,
  ClipboardList,
  UserX,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  allocation,
  clock,
  euro,
  formatDay,
  lessonName,
  paymentInfo,
  paymentDay,
  shiftDate,
  type Snapshot,
  type Reservation,
} from "@/lib/model";
import { ops, revenueSeries, capacity } from "@/lib/metrics";
import { assignmentQueue } from "@/lib/auto-assign";
import { instructorDayStatus } from "@/lib/instructor-absences";
import { Avatar, Badge, Button, Empty } from "./ui";

export function Overview({
  school,
  staffName,
  onPlanner,
  onInstructors,
  onReservations,
  onCustomer,
  onPending,
  onOpen,
}: {
  school: Snapshot;
  staffName: string;
  onPlanner: () => void;
  onInstructors: () => void;
  onReservations: () => void;
  onCustomer: () => void;
  onPending: () => void;
  onOpen: (id: string) => void;
}) {
  const { tr, language } = useUi();
  const [period, setPeriod] = useState(7);
  const day = paymentDay(school);
  const d = useMemo(() => ops(school, day), [school, day]);
  const group = useMemo(() => capacity(school), [school]);
  const previous = useMemo(() => {
    const yesterday = shiftDate(day, -1);
    return school.payments.reduce(
      (sum, p) => sum + (p.businessDate === yesterday ? p.cents : 0),
      0,
    );
  }, [school, day]);
  const change = previous
    ? Math.round(((d.revenue - previous) * 100) / previous)
    : 0;
  const queue = assignmentQueue(school, day);
  const needsInstructor = queue.reservations.length + queue.courses.length;
  const absent = school.instructors.filter((i) => {
    const { status } = instructorDayStatus(i, day);
    return status === "absent" || status === "partial";
  }).length;
  const recent = [...d.reservations]
    .sort((a, b) => a.start - b.start)
    .slice(0, 6);
  const cards = [
    {
      title: "Lessons today",
      value: d.lessons,
      icon: CalendarDays,
      color: "blue",
      foot: tr("{privateCount} private · {groupCount} group sessions", {
        privateCount: d.privateLessons.length,
        groupCount: d.courses.length,
      }),
      action: onPlanner,
    },
    {
      title: "School sales today",
      value: euro(d.revenue, language),
      icon: Euro,
      color: "green",
      foot:
        Math.abs(change) < 125 && previous
          ? tr("{percent}% vs yesterday", { percent: Math.abs(change) })
          : "Net payments received",
      trend: Math.abs(change) < 125 && previous ? (change >= 0 ? 1 : -1) : 0,
      action: undefined,
    },
    {
      title: "Instructors available",
      value: d.available.length,
      icon: Users,
      color: "violet",
      foot: tr("{count} teaching today", { count: d.onSnow }),
      action: onPlanner,
    },
    {
      title: "Unassigned bookings",
      value: d.unassigned.length,
      icon: ClipboardList,
      color: "amber",
      foot: "Awaiting instructor assignment",
      action: onPending,
    },
  ];
  return (
    <>
      <section className="today-bar" aria-label={tr("Today")}>
        <div className="today-when">
          <CalendarDays size={18} aria-hidden />
          <div>
            <strong>
              {formatDay(
                day,
                { weekday: "long", day: "numeric", month: "long" },
                language,
              )}
            </strong>
            <small>
              {tr("Welcome, {name}", { name: staffName.split(" ")[0] })}
            </small>
          </div>
        </div>
        <div className="today-alerts">
          {needsInstructor > 0 && (
            <button
              type="button"
              className="today-alert amber"
              onClick={onPending}
            >
              <ClipboardList size={15} aria-hidden />
              {tr(
                needsInstructor === 1
                  ? "1 lesson needs an instructor"
                  : "{count} lessons need an instructor",
                { count: needsInstructor },
              )}
              <ArrowRight size={14} aria-hidden />
            </button>
          )}
          {absent > 0 && (
            <button
              type="button"
              className="today-alert red"
              onClick={onInstructors}
            >
              <UserX size={15} aria-hidden />
              {tr(
                absent === 1
                  ? "1 instructor absent"
                  : "{count} instructors absent",
                { count: absent },
              )}
              <ArrowRight size={14} aria-hidden />
            </button>
          )}
          {!needsInstructor && !absent && (
            <span className="today-alert green">
              <Check size={15} aria-hidden /> {tr("Everything is covered")}
            </span>
          )}
        </div>
      </section>
      <section className="metrics-grid" aria-label={tr("Daily metrics")}>
        {cards.map((m) => (
          <article key={m.title} className="metric-card">
            <div className="metric-heading">
              <span className={`tile-icon ${m.color}`}>
                <m.icon size={18} />
              </span>
              {m.action && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={tr("Open {name}", {
                    name: tr(m.title).toLowerCase(),
                  })}
                  onClick={m.action}
                >
                  <ArrowUpRight size={16} />
                </Button>
              )}
            </div>
            <p>{tr(m.title)}</p>
            <strong>{m.value}</strong>
            <small
              className={
                m.trend === 1 ? "positive" : m.trend === -1 ? "negative" : ""
              }
            >
              {m.trend === 1 && <ArrowUpRight size={14} />}
              {m.trend === -1 && <ArrowDownRight size={14} />}
              {tr(m.foot)}
            </small>
          </article>
        ))}
      </section>
      <div className="overview-panels">
        <section className="panel revenue-panel">
          <header className="panel-header">
            <div>
              <h2>{tr("Revenue overview")}</h2>
              <p>{tr("Net payments for private lessons and group courses")}</p>
            </div>
            <label className="select-wrap">
              <select
                aria-label={tr("Revenue period")}
                value={period}
                onChange={(e) => setPeriod(Number(e.target.value))}
              >
                <option value={7}>{tr("Last 7 days")}</option>
                <option value={14}>{tr("Last 14 days")}</option>
                <option value={30}>{tr("Last 30 days")}</option>
              </select>
              <ChevronDown size={14} />
            </label>
          </header>
          <div className="chart-legend">
            <span>
              <i className="legend-blue" /> {tr("Private lessons")}
            </span>
            <span>
              <i className="legend-sky" /> {tr("Group courses")}
            </span>
          </div>
          <div className="chart">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={revenueSeries(school, day, period).map((row) => ({
                  ...row,
                  label: tr(row.label),
                }))}
                margin={{ top: 8, right: 10, left: 0, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="rev-blue" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#2470ec" stopOpacity={0.16} />
                    <stop
                      offset="100%"
                      stopColor="#2470ec"
                      stopOpacity={0.015}
                    />
                  </linearGradient>
                  <linearGradient id="rev-sky" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#7cc2f8" stopOpacity={0.14} />
                    <stop
                      offset="100%"
                      stopColor="#7cc2f8"
                      stopOpacity={0.01}
                    />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#eaf0f6" vertical={false} />
                <XAxis
                  dataKey={period === 7 ? "label" : "short"}
                  tickLine={false}
                  axisLine={false}
                  tickMargin={10}
                  tick={{ fontSize: 11, fill: "#637289" }}
                  minTickGap={20}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 11, fill: "#637289" }}
                  width={54}
                  tickFormatter={(v) =>
                    v >= 1000 ? "€" + v / 1000 + "k" : "€" + v
                  }
                />
                <Tooltip
                  labelFormatter={(_, p) => p[0]?.payload?.short ?? ""}
                  formatter={(v, name) => [
                    euro(Number(v) * 100, language),
                    name === "private" ? "Private lessons" : "Group courses",
                  ]}
                />
                <Area
                  isAnimationActive={false}
                  type="monotone"
                  dataKey="private"
                  name={tr("Private lessons")}
                  stroke="#246bea"
                  strokeWidth={2.4}
                  fill="url(#rev-blue)"
                />
                <Area
                  isAnimationActive={false}
                  type="monotone"
                  dataKey="group"
                  name={tr("Group courses")}
                  stroke="#69b6f2"
                  strokeWidth={2}
                  fill="url(#rev-sky)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
        <section className="panel ops-panel">
          <header className="panel-header">
            <div>
              <h2>{tr("Operations")}</h2>
              <p>{tr("What needs your attention")}</p>
            </div>
            <span className="tile-icon plain">
              <Activity size={18} />
            </span>
          </header>
          <div className="ops-rows">
            <button onClick={onPending}>
              <span className="tile-icon amber">
                <TriangleAlert size={17} />
              </span>
              <span>
                <strong>
                  {d.warnings.length
                    ? tr("{count} scheduling conflicts", {
                        count: d.warnings.length,
                      })
                    : tr("Instructor assignments")}
                </strong>
                <small>
                  {d.warnings.length
                    ? tr("Review affected bookings")
                    : tr("{count} bookings need an instructor", {
                        count: d.unassigned.length,
                      })}
                </small>
              </span>
              <ArrowRight size={15} />
            </button>
            <button onClick={onReservations}>
              <span className="tile-icon blue">
                <CalendarDays size={17} />
              </span>
              <span>
                <strong>
                  {d.upcoming} {tr("upcoming reservations")}
                </strong>
                <small>
                  {tr("After")} {formatDay(day, undefined, language)}
                </small>
              </span>
              <ArrowRight size={15} />
            </button>
          </div>
          <div className="occupancy">
            <div>
              <strong>{tr("Group course capacity")}</strong>
              <span>
                {group.booked} / {group.total} {tr("seats")}
              </span>
            </div>
            <progress value={group.percent} max={100} />
          </div>
        </section>
      </div>
      <section className="panel table-panel">
        <header className="panel-header">
          <div>
            <h2>{tr("Today’s reservations")}</h2>
            <p>
              {formatDay(
                day,
                {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                },
                language,
              )}
            </p>
          </div>
          <Button variant="outline" size="small" onClick={onReservations}>
            {tr("View reservations")} <ArrowRight size={14} />
          </Button>
        </header>
        <ReservationTable school={school} rows={recent} onOpen={onOpen} />
      </section>
      <section className="panel activity-panel">
        <header className="panel-header">
          <div>
            <h2>{tr("Recent activity")}</h2>
            <p>{tr("Latest activity from the school")}</p>
          </div>
          <Button variant="outline" size="small" onClick={onCustomer}>
            <Plus size={15} /> {tr("Register customer")}
          </Button>
        </header>
        {school.activity.length === 0 ? (
          <Empty />
        ) : (
          school.activity.slice(0, 5).map((a) => (
            <button
              className="activity-row"
              key={a.id}
              onClick={() => a.reservationId && onOpen(a.reservationId)}
              disabled={!a.reservationId}
            >
              <span className="tile-icon green">
                <Check size={16} />
              </span>
              <span>
                <strong>{tr(a.title)}</strong>
                <small>{a.detail}</small>
              </span>
              <time>
                <Clock3 size={13} />
                {new Intl.DateTimeFormat(
                  language === "en" ? "en-GB" : language,
                  {
                    dateStyle: "medium",
                    timeStyle: "short",
                    timeZone: "Europe/Rome",
                  },
                ).format(new Date(a.at))}
              </time>
            </button>
          ))
        )}
      </section>
    </>
  );
}
export function ReservationTable({
  school,
  rows,
  onOpen,
  showPayment = true,
}: {
  school: Snapshot;
  rows: Reservation[];
  showPayment?: boolean;
  onOpen: (id: string) => void;
}) {
  const { tr, language } = useUi();
  if (!rows.length)
    return (
      <Empty title={tr("No reservations found")}>
        {tr("Try a different search or filter.")}
      </Empty>
    );
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>{tr("Reservation")}</th>
            <th>{tr("Lesson")}</th>
            <th>{tr("Date & time")}</th>
            <th>{tr("Instructor")}</th>
            <th>{tr("Status")}</th>
            {showPayment && <th>{tr("Payment")}</th>}
            <th className="align-right">{tr("Total")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const c = school.customers.find((c) => c.id === r.customerId);
            const i = school.instructors.find(
              (i) => i.id === allocation(school, r),
            );
            return (
              <tr key={r.id} onClick={() => onOpen(r.id)}>
                <td>
                  <button
                    className="table-person"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpen(r.id);
                    }}
                  >
                    <Avatar
                      name={c?.name ?? "Guest"}
                      color={r.id.charCodeAt(r.id.length - 1) % 8}
                    />
                    <span>
                      <strong>{c?.name ?? tr("Guest")}</strong>
                      <small>
                        {r.id} · {tr(r.source)}
                      </small>
                    </span>
                  </button>
                </td>
                <td>{tr(lessonName(school, r))}</td>
                <td>
                  <span>{formatDay(r.date, undefined, language)}</span>
                  <small>
                    {clock(r.start)}–{clock(r.start + r.duration)}
                  </small>
                </td>
                <td>
                  {i?.name ?? (
                    <span className="needs-instructor">{tr("Unassigned")}</span>
                  )}
                </td>
                <td>
                  <Badge value={r.status} />
                </td>
                {showPayment && (
                  <td>
                    <Badge value={paymentInfo(school, r).status} />
                  </td>
                )}
                <td className="align-right">
                  <strong>{euro(r.total, language)}</strong>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
