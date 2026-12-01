import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { DisplayRefresh } from "@/components/display-refresh";
import {
  DisplayBoard,
  type DisplayLesson,
  type DisplayRow,
} from "@/components/display-board";
import { redirect } from "next/navigation";
import { getIdentity } from "@/lib/auth";
import { repository } from "@/lib/repository";
import { serverUi } from "@/lib/app-language-server";
import {
  active,
  clampDate,
  formatDay,
  isPaidBlock,
  planningRange,
  privateSessions,
  romeDate,
  shiftDate,
  weekday,
} from "@/lib/model";
import { isAwaitingCheckout } from "@/lib/office-model";
import { validDate } from "@/lib/rules";

export const metadata = { robots: { index: false, follow: false } };

/** "Anna Pichler" → "Anna P." keeps guest names discreet on a public screen. */
function discreet(name: string) {
  const [given, ...rest] = name.trim().split(/\s+/);
  const surname = rest.at(-1);
  return surname ? `${given} ${surname[0]}.` : given;
}

export default async function PlanningDisplay({
  searchParams,
}: {
  searchParams: Promise<{
    date?: string;
    location?: string;
    all?: string;
    compact?: string;
  }>;
}) {
  const actor = await getIdentity();
  if (!actor) redirect("/login");
  if (actor.role === "instructor") redirect("/instructor");
  const [school, query, { tr, language }] = await Promise.all([
    repository.read(),
    searchParams,
    serverUi(),
  ]);
  const today = school.demo ? school.settings.demoDate : romeDate();
  const range = planningRange(school.settings, today);
  const date = clampDate(
    query.date && validDate(query.date) ? query.date : today,
    range,
  );
  const location =
    school.settings.locations.find((item) => item.id === query.location)?.id ??
    "";
  const showAll = query.all === "1";
  // Large schools default to compact rows so more instructors fit per page.
  const compact =
    query.compact === "1" ||
    (query.compact !== "0" && school.instructors.length > 60);
  const here = (id: string) => !location || id === location;
  const customers = new Map(school.customers.map((c) => [c.id, c.name]));
  const products = new Map(school.products.map((p) => [p.id, p.name]));
  const locations = new Map(
    school.settings.locations.map((item) => [item.id, item.name]),
  );
  const shortLocation = (id: string) =>
    (locations.get(id) ?? "").split("·").at(-1)?.trim() ?? "";

  const lessons = new Map<string, DisplayLesson[]>();
  const unassigned: DisplayLesson[] = [];
  const push = (instructorId: string | null, lesson: DisplayLesson) => {
    if (!instructorId) return unassigned.push(lesson);
    const list = lessons.get(instructorId);
    if (list) list.push(lesson);
    else lessons.set(instructorId, [lesson]);
  };
  for (const r of school.reservations) {
    if (
      r.courseId ||
      r.date > date ||
      !here(r.locationId) ||
      !active(r) ||
      isAwaitingCheckout(school, r.id)
    )
      continue;
    for (const slot of privateSessions(r))
      if (slot.date === date)
        push(r.instructorId, {
          id: slot.id,
          start: slot.start,
          duration: slot.duration,
          title: discreet(customers.get(r.customerId) ?? r.id),
          detail: tr(products.get(r.productId ?? "") ?? r.discipline),
          location: shortLocation(r.locationId),
          count: r.participants.length,
          kind:
            r.status === "Pending"
              ? "pending"
              : r.discipline === "Snowboard"
                ? "snowboard"
                : "private",
        });
  }
  for (const course of school.courses) {
    if (!course.published || !here(course.locationId)) continue;
    const count = school.reservations
      .filter((r) => r.courseId === course.id && active(r))
      .reduce((n, r) => n + r.participants.length, 0);
    for (const slot of course.sessions)
      if (slot.date === date)
        push(course.instructorId, {
          id: slot.id,
          start: slot.start,
          duration: slot.duration,
          title: course.name,
          detail: tr("Group"),
          location: shortLocation(course.locationId),
          count,
          kind: "group",
        });
  }

  const rows: DisplayRow[] = school.instructors
    .filter((i) => i.active && (!location || i.locations.includes(location)))
    .map((i) => {
      const shift = i.shifts.find((item) => item.weekday === weekday(date));
      const absence = i.blocks.find((b) => b.date === date);
      return {
        id: i.id,
        name: i.name,
        color: i.color,
        shift: shift ? { start: shift.start, end: shift.end } : null,
        breaks: shift?.breaks ?? [],
        absence: absence
          ? {
              start: absence.start,
              end: absence.end,
              reason: tr(absence.reason),
              duty: isPaidBlock(absence),
            }
          : null,
        lessons: (lessons.get(i.id) ?? []).sort((a, b) => a.start - b.start),
      };
    })
    .filter((row) => showAll || row.lessons.length || row.absence)
    .sort(
      (a, b) =>
        (a.lessons[0]?.start ?? 9999) - (b.lessons[0]?.start ?? 9999) ||
        a.name.localeCompare(b.name),
    );
  const all = [...rows.flatMap((row) => row.lessons), ...unassigned];
  const stats = {
    lessons: all.length,
    guests: all.reduce((n, l) => n + l.count, 0),
    teaching: rows.filter((row) => row.lessons.length).length,
    absent: rows.filter((row) => row.absence && !row.absence.duty).length,
    unassigned: unassigned.length,
  };
  const link = (overrides: Record<string, string | undefined>) => {
    const params = new URLSearchParams();
    const merged = {
      date,
      location,
      all: showAll ? "1" : undefined,
      compact: compact ? "1" : "0",
      ...overrides,
    };
    for (const [key, value] of Object.entries(merged))
      if (value) params.set(key, value);
    return "/planning-display?" + params.toString();
  };
  const previous = shiftDate(date, -1);
  const next = shiftDate(date, 1);

  return (
    <main className="planning-display">
      <DisplayRefresh />
      <header className="display-header">
        <div>
          <p className="display-school">{school.settings.name}</p>
          <h1>
            {formatDay(
              date,
              { weekday: "long", day: "numeric", month: "long" },
              language,
            )}
            {location && <span> · {locations.get(location)}</span>}
          </h1>
        </div>
        <dl className="display-stats">
          <div>
            <dt>{tr("Lessons")}</dt>
            <dd>{stats.lessons}</dd>
          </div>
          <div>
            <dt>{tr("Guests")}</dt>
            <dd>{stats.guests}</dd>
          </div>
          <div>
            <dt>{tr("Instructors teaching")}</dt>
            <dd>{stats.teaching}</dd>
          </div>
          {stats.absent > 0 && (
            <div className="display-stat-absent">
              <dt>{tr("Absent")}</dt>
              <dd>{stats.absent}</dd>
            </div>
          )}
          {stats.unassigned > 0 && (
            <div className="display-stat-warning">
              <dt>{tr("Unassigned")}</dt>
              <dd>{stats.unassigned}</dd>
            </div>
          )}
        </dl>
      </header>
      <form className="display-filters" action="/planning-display">
        <div className="display-day-nav">
          {previous >= range.min ? (
            <Link
              className="button outline icon-button"
              href={link({ date: previous })}
              aria-label={tr("Previous date")}
            >
              <ChevronLeft size={17} aria-hidden />
            </Link>
          ) : (
            <span className="button outline icon-button disabled" aria-hidden>
              <ChevronLeft size={17} />
            </span>
          )}
          <input
            type="date"
            name="date"
            aria-label={tr("Date")}
            defaultValue={date}
            min={range.min}
            max={range.max}
            required
          />
          {next <= range.max ? (
            <Link
              className="button outline icon-button"
              href={link({ date: next })}
              aria-label={tr("Next date")}
            >
              <ChevronRight size={17} aria-hidden />
            </Link>
          ) : (
            <span className="button outline icon-button disabled" aria-hidden>
              <ChevronRight size={17} />
            </span>
          )}
          {date !== today && (
            <Link className="button ghost small" href={link({ date: today })}>
              {tr("Today")}
            </Link>
          )}
        </div>
        <select
          name="location"
          aria-label={tr("Location")}
          defaultValue={location}
        >
          <option value="">{tr("All locations")}</option>
          {school.settings.locations.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        <label className="check">
          <input
            type="checkbox"
            name="all"
            value="1"
            defaultChecked={showAll}
          />{" "}
          {tr("Include free instructors")}
        </label>
        <input type="hidden" name="compact" value="0" />
        <label className="check">
          <input
            type="checkbox"
            name="compact"
            value="1"
            defaultChecked={compact}
          />{" "}
          {tr("Compact rows")}
        </label>
        <button className="button primary" type="submit">
          {tr("Show timetable")}
        </button>
        <Link className="button outline display-back" href="/?view=planner">
          {tr("Back to planning")}
        </Link>
      </form>
      <DisplayBoard
        rows={rows}
        unassigned={unassigned.sort((a, b) => a.start - b.start)}
        open={school.settings.open}
        close={school.settings.close}
        isToday={date === today}
        compact={compact}
      />
    </main>
  );
}
