"use client";
import { useUi } from "@/components/app-language";
import { active, clock, formatDay, weekday, type Snapshot } from "@/lib/model";
import { Empty, cn } from "./ui";

/** Group courses as rows, like the instructor board but for courses. */
export function CourseBoard({
  school,
  days,
  min,
  max,
  search,
  location,
  discipline,
  onCourse,
}: {
  school: Snapshot;
  days: string[];
  min: number;
  max: number;
  search: string;
  location: string;
  discipline: string;
  onCourse: (id: string) => void;
}) {
  const { tr, language } = useUi();
  const names = new Map(school.instructors.map((i) => [i.id, i.name]));
  const places = new Map(school.settings.locations.map((l) => [l.id, l.name]));
  const courses = school.courses.filter(
    (c) =>
      c.published &&
      c.name.toLowerCase().includes(search.toLowerCase()) &&
      (!location || c.locationId === location) &&
      (!discipline || c.discipline === discipline) &&
      c.sessions.some((slot) => days.includes(slot.date)),
  );
  const hours = Array.from(
    { length: Math.floor((max - min) / 60) },
    (_, n) => min + n * 60,
  );
  const pct = (value: number) => (100 * (value - min)) / (max - min);
  if (!courses.length)
    return <Empty title={tr("No group courses on these days")} />;
  return (
    <div className="course-board" role="region" aria-label={tr("Course board")}>
      <div
        className="course-grid"
        style={{
          gridTemplateColumns: `minmax(200px, 1.2fr) repeat(${days.length}, minmax(${days.length > 1 ? 150 : 560}px, ${days.length > 1 ? 1 : 4}fr))`,
        }}
      >
        <div className="course-head course-name">{tr("Course")}</div>
        {days.map((date) => (
          <div
            key={date}
            className={cn(
              "course-head",
              date === school.settings.demoDate && "is-today",
              [0, 6].includes(weekday(date)) && "is-weekend",
            )}
          >
            <strong>
              {formatDay(
                date,
                { weekday: "short", day: "numeric", month: "short" },
                language,
              )}
            </strong>
            {days.length === 1 && (
              <span className="course-hours">
                {hours.map((hour) => (
                  <small key={hour} style={{ left: pct(hour) + "%" }}>
                    {clock(hour)}
                  </small>
                ))}
              </span>
            )}
          </div>
        ))}
        {courses.map((course) => {
          const enrolled = school.reservations
            .filter((r) => r.courseId === course.id && active(r))
            .reduce((sum, r) => sum + r.participants.length, 0);
          return (
            <div key={course.id} className="course-row">
              <button
                type="button"
                className="course-name"
                onClick={() => onCourse(course.id)}
              >
                <strong>{course.name}</strong>
                <small>
                  {places.get(course.locationId)} · {enrolled}/{course.max}
                </small>
              </button>
              {days.map((date) => (
                <div
                  key={date}
                  className={cn(
                    "course-track",
                    [0, 6].includes(weekday(date)) && "is-weekend",
                  )}
                >
                  {course.sessions
                    .filter((slot) => slot.date === date)
                    .map((slot) => (
                      <button
                        type="button"
                        key={slot.id}
                        className={cn(
                          "course-session",
                          !course.instructorId && "unassigned",
                        )}
                        style={{
                          left: pct(slot.start) + "%",
                          width:
                            pct(slot.start + slot.duration) -
                            pct(slot.start) +
                            "%",
                        }}
                        onClick={() => onCourse(course.id)}
                      >
                        <strong>
                          {clock(slot.start)}–
                          {clock(slot.start + slot.duration)}
                        </strong>
                        <small>
                          {names.get(course.instructorId ?? "") ??
                            tr("Needs an instructor")}
                        </small>
                      </button>
                    ))}
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
