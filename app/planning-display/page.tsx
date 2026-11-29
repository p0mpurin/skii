import Link from "next/link";
import { DisplayRefresh } from "@/components/display-refresh";
import { redirect } from "next/navigation";
import { getIdentity } from "@/lib/auth";
import { repository } from "@/lib/repository";
import { serverUi } from "@/lib/app-language-server";
import {
  active,
  clock,
  formatDay,
  privateSessions,
  romeDate,
} from "@/lib/model";
import { isAwaitingCheckout } from "@/lib/office-model";
import { validDate } from "@/lib/rules";

export const metadata = { robots: { index: false, follow: false } };

export default async function PlanningDisplay({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; location?: string }>;
}) {
  const actor = await getIdentity();
  if (!actor) redirect("/login");
  if (actor.role === "instructor") redirect("/instructor");
  const [school, query, { tr, language }] = await Promise.all([
    repository.read(),
    searchParams,
    serverUi(),
  ]);
  const date =
    query.date && validDate(query.date)
      ? query.date
      : school.demo
        ? school.settings.demoDate
        : romeDate();
  const location =
    school.settings.locations.find((item) => item.id === query.location)?.id ??
    "";
  const reservations = school.reservations.filter(
    (r) => active(r) && !isAwaitingCheckout(school, r.id),
  );
  const instructors = new Map(
    school.instructors.map((item) => [item.id, item.name]),
  );
  const locations = new Map(
    school.settings.locations.map((item) => [item.id, item.name]),
  );
  const courses = school.courses.filter(
    (course) =>
      course.published && (!location || course.locationId === location),
  );
  const rows = [
    ...reservations
      .filter(
        (r) =>
          !r.courseId &&
          r.instructorId &&
          r.date <= date &&
          (!location || r.locationId === location),
      )
      .flatMap((r) =>
        privateSessions(r)
          .filter((slot) => slot.date === date)
          .map((slot) => ({
            ...slot,
            title:
              school.products.find((item) => item.id === r.productId)?.name ??
              "Private",
            location: r.locationId,
            instructor: r.instructorId,
            count: r.participants.length,
          })),
      ),
    ...courses.flatMap((course) =>
      course.sessions
        .filter((slot) => slot.date === date)
        .map((slot) => ({
          ...slot,
          title: course.name,
          location: course.locationId,
          instructor: course.instructorId,
          count: reservations
            .filter((r) => r.courseId === course.id)
            .reduce((n, r) => n + r.participants.length, 0),
        })),
    ),
  ].sort((a, b) => a.start - b.start || a.title.localeCompare(b.title));

  return (
    <main className="planning-display">
      <DisplayRefresh />
      <header className="page-heading">
        <div>
          <h1>{school.settings.name}</h1>
          <p>
            {formatDay(
              date,
              { weekday: "long", day: "numeric", month: "long" },
              language,
            )}
          </p>
        </div>
        <Link className="button outline" href="/?view=planner">
          {tr("Back to planning")}
        </Link>
      </header>
      <form className="panel display-filters" action="/planning-display">
        <label>
          {tr("Date")}
          <input type="date" name="date" defaultValue={date} required />
        </label>
        <label>
          {tr("Location")}
          <select name="location" defaultValue={location}>
            <option value="">{tr("All locations")}</option>
            {school.settings.locations.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <button className="button primary" type="submit">
          {tr("Show timetable")}
        </button>
      </form>
      <section className="panel" aria-label={tr("Instructor timetable")}>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                {[
                  "Time",
                  "Lesson",
                  "Location",
                  "Instructor",
                  "Participants",
                ].map((title) => (
                  <th key={title}>{tr(title)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    {clock(row.start)}–{clock(row.start + row.duration)}
                  </td>
                  <td>{tr(row.title)}</td>
                  <td>{locations.get(row.location)}</td>
                  <td>{instructors.get(row.instructor ?? "") ?? "—"}</td>
                  <td>{row.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!rows.length && (
          <p className="display-empty">{tr("No lessons scheduled")}</p>
        )}
      </section>
    </main>
  );
}
