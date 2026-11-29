"use client";
import { useState, type FormEvent } from "react";
import {
  ArrowUpRight,
  CalendarDays,
  MountainSnow,
  Plus,
  Users,
  X,
} from "lucide-react";
import {
  active,
  disciplines,
  clock,
  euro,
  formatDay,
  languageNames,
  languages,
  levels,
  minutes,
  qualifications,
  shiftDate,
  type Course,
  type Product,
  type Session,
  type Snapshot,
} from "@/lib/model";
import { groupSeats } from "@/lib/rules";
import { errorMessage, type Mutate } from "@/lib/client";
import {
  Badge,
  Button,
  Dialog,
  Empty,
  ErrorText,
  Field,
  labelOption,
} from "./ui";
export function Courses({
  school,
  onCourse,
  onProduct,
}: {
  school: Snapshot;
  onCourse: (id: string) => void;
  onProduct: (id: string) => void;
}) {
  const [type, setType] = useState("Group courses");
  return (
    <>
      <header className="page-heading">
        <div>
          <h1>Courses</h1>
          <p>Set up private lessons and manage group programs.</p>
        </div>
        <Button
          onClick={() =>
            type === "Group courses" ? onCourse("new") : onProduct("new")
          }
        >
          <Plus size={17} />{" "}
          {type === "Group courses" ? "New group course" : "New private lesson"}
        </Button>
      </header>
      <nav className="tabs page-tabs">
        {["Group courses", "Private lessons"].map((t) => (
          <button
            key={t}
            className={type === t ? "selected" : ""}
            onClick={() => setType(t)}
          >
            {t}
          </button>
        ))}
      </nav>
      {type === "Group courses" ? (
        <div className="people-grid">
          {school.courses.map((c) => {
            const seats = groupSeats(school, c);
            return (
              <button
                className="panel course-card"
                key={c.id}
                onClick={() => onCourse(c.id)}
              >
                <div>
                  <span className="tile-icon blue">
                    <Users size={18} />
                  </span>
                  <ArrowUpRight size={17} />
                </div>
                <h2>{c.name}</h2>
                <p>
                  {c.discipline} · Ages {c.minAge}–{c.maxAge} · {c.level}
                </p>
                <p>
                  <CalendarDays size={15} /> {formatDay(c.sessions[0].date)} –{" "}
                  {formatDay(c.sessions.at(-1)!.date)} · {c.sessions.length}{" "}
                  sessions
                </p>
                <div className="course-capacity">
                  <progress max={c.max} value={c.max - seats} />
                  <small>
                    {c.max - seats}/{c.max} enrolled
                  </small>
                </div>
                <div>
                  <strong>{euro(c.price)} / person</strong>
                  <Badge
                    value={
                      c.published ? (seats ? "Published" : "Full") : "Draft"
                    }
                  />
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="people-grid">
          {school.products.map((p) => (
            <button
              className="panel course-card"
              key={p.id}
              onClick={() => onProduct(p.id)}
            >
              <div>
                <span className="tile-icon blue">
                  <MountainSnow size={18} />
                </span>
                <ArrowUpRight size={16} />
              </div>
              <h2>{p.name}</h2>
              <p>
                {p.durations.join(", ")} minutes · Up to {p.maxParticipants}{" "}
                people
              </p>
              <div>
                <strong>{euro(p.base)} / hour</strong>
                <span>{euro(p.additional)} each additional guest</span>
              </div>
            </button>
          ))}
        </div>
      )}
    </>
  );
}
export function CourseEditor({
  school,
  course,
  mutate,
  onClose,
  onBooking,
}: {
  school: Snapshot;
  course?: Course;
  mutate: Mutate;
  onClose: () => void;
  onBooking: (id: string) => void;
}) {
  const [tab, setTab] = useState("Course details");
  const [sport, setSport] = useState<Course["discipline"]>(
    course?.discipline ?? "Ski",
  );
  const [sessions, setSessions] = useState<Session[]>(
    course?.sessions ?? [
      {
        id: crypto.randomUUID(),
        date: school.settings.demoDate,
        start: 600,
        duration: 120,
      },
    ],
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const roster = school.reservations.filter(
    (r) => r.courseId === course?.id && active(r),
  );
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const read = (key: string) => String(data.get(key) ?? "");
    setBusy(true);
    setError("");
    try {
      await mutate({
        type: "course",
        course: {
          id: course?.id ?? crypto.randomUUID(),
          name: read("name"),
          discipline: read("discipline") as Course["discipline"],
          imageUrl: read("imageUrl"),
          locationId: read("location"),
          sessions,
          min: Number(read("min")),
          max: Number(read("max")),
          minAge: Number(read("minAge")),
          maxAge: Number(read("maxAge")),
          level: read("level") as Course["level"],
          language: read("language") as Course["language"],
          instructorId: read("instructor") || null,
          qualification: read("qualification"),
          price: Math.round(Number(read("price")) * 100),
          published: !!data.get("published"),
        },
      });
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  const update = (id: string, values: Partial<Session>) =>
    setSessions(sessions.map((s) => (s.id === id ? { ...s, ...values } : s)));
  function append(amount: number) {
    const previous = sessions.at(-1)!;
    const next = Array.from(
      { length: Math.min(amount, 31 - sessions.length) },
      (_, n) => ({
        ...previous,
        id: crypto.randomUUID(),
        date: shiftDate(previous.date, n + 1),
      }),
    );
    setSessions([...sessions, ...next]);
  }
  return (
    <Dialog
      title={course?.name ?? "New group course"}
      subtitle={
        course
          ? roster.reduce((n, r) => n + r.participants.length, 0) +
            " enrolled across " +
            course.sessions.length +
            " sessions"
          : "Publish a recurring course in the storefront."
      }
      onClose={onClose}
      drawer
    >
      {course && (
        <nav className="tabs">
          {["Course details", "Participant roster"].map((t) => (
            <button
              key={t}
              className={t === tab ? "selected" : ""}
              onClick={() => setTab(t)}
            >
              {t}
            </button>
          ))}
        </nav>
      )}
      {tab === "Course details" ? (
        <form className="dialog-form" onSubmit={save}>
          <div className="form-grid">
            <Field label="Course name" wide>
              <input name="name" required defaultValue={course?.name} />
            </Field>
            <Field label="Photo URL (optional)" wide>
              <input
                name="imageUrl"
                type="url"
                placeholder="https://…"
                defaultValue={course?.imageUrl}
              />
            </Field>
            <Field label="Sport">
              <select
                name="discipline"
                value={sport}
                onChange={(event) =>
                  setSport(event.target.value as Course["discipline"])
                }
              >
                {disciplines.map(labelOption)}
              </select>
            </Field>
            <Field label="Location & meeting point">
              <select name="location" defaultValue={course?.locationId}>
                {school.settings.locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Minimum participants">
              <input
                type="number"
                name="min"
                min={1}
                max={100}
                required
                defaultValue={course?.min ?? 3}
              />
            </Field>
            <Field label="Maximum capacity">
              <input
                type="number"
                name="max"
                min={1}
                max={100}
                required
                defaultValue={course?.max ?? 8}
              />
            </Field>
            <Field label="Minimum age">
              <input
                type="number"
                name="minAge"
                min={3}
                max={110}
                required
                defaultValue={course?.minAge ?? 5}
              />
            </Field>
            <Field label="Maximum age">
              <input
                type="number"
                name="maxAge"
                min={3}
                max={110}
                required
                defaultValue={course?.maxAge ?? 12}
              />
            </Field>
            <Field label="Skill level">
              <select name="level" defaultValue={course?.level}>
                {levels.map(labelOption)}
              </select>
            </Field>
            <Field label="Course language">
              <select name="language" defaultValue={course?.language ?? "en"}>
                {languages.map((l) => (
                  <option key={l} value={l}>
                    {languageNames[l]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Assigned instructor">
              <select
                name="instructor"
                defaultValue={course?.instructorId ?? ""}
              >
                <option value="">Assign later</option>
                {school.instructors
                  .filter(
                    (i) =>
                      (i.active && i.disciplines.includes(sport)) ||
                      i.id === course?.instructorId,
                  )
                  .map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label="Required qualification">
              <select
                name="qualification"
                defaultValue={course?.qualification ?? "Children specialist"}
              >
                {qualifications.map(labelOption)}
              </select>
            </Field>
            <Field label="Price per participant (€)">
              <input
                type="number"
                name="price"
                min=".01"
                step=".01"
                required
                defaultValue={course ? course.price / 100 : 185}
              />
            </Field>
          </div>
          <div className="inline-heading">
            <h3>Course sessions</h3>
            <Button variant="outline" size="small" onClick={() => append(2)}>
              Repeat next 2 days
            </Button>
          </div>
          {sessions.map((s, n) => (
            <div className="session-row" key={s.id}>
              <Field label={"Session " + (n + 1)}>
                <input
                  type="date"
                  required
                  value={s.date}
                  onChange={(e) => update(s.id, { date: e.target.value })}
                />
              </Field>
              <Field label="Time">
                <input
                  type="time"
                  step={900}
                  required
                  value={clock(s.start)}
                  onChange={(e) =>
                    update(s.id, { start: minutes(e.target.value) })
                  }
                />
              </Field>
              <Field label="Minutes">
                <input
                  type="number"
                  min={30}
                  max={480}
                  step={15}
                  value={s.duration || ""}
                  required
                  onChange={(e) =>
                    update(s.id, { duration: Number(e.target.value) })
                  }
                />
              </Field>
              <Button
                size="icon"
                variant="ghost"
                disabled={sessions.length === 1}
                aria-label={"Remove session " + (n + 1)}
                onClick={() =>
                  setSessions(sessions.filter((x) => x.id !== s.id))
                }
              >
                <X size={16} />
              </Button>
            </div>
          ))}
          <Button
            variant="outline"
            size="small"
            disabled={sessions.length >= 31}
            onClick={() => append(1)}
          >
            <Plus size={15} /> Add session
          </Button>
          <label className="check">
            <input
              name="published"
              type="checkbox"
              defaultChecked={course?.published ?? true}
            />{" "}
            Publish in storefront
          </label>
          <ErrorText error={error} />
          <footer className="dialog-actions">
            <Button type="submit" disabled={busy}>
              Save course
            </Button>
          </footer>
        </form>
      ) : (
        <div className="dialog-form">
          {roster.length ? (
            roster.flatMap((r) =>
              r.participants.map((p, i) => (
                <button
                  key={r.id + "-" + i}
                  className="mini-row"
                  onClick={() => onBooking(r.id)}
                >
                  <span>
                    <strong>{p.name}</strong>
                    <small>
                      {p.age} years · {p.level} · {languageNames[p.language]}
                    </small>
                  </span>
                  <span>
                    {r.id} <ArrowUpRight size={14} />
                  </span>
                </button>
              )),
            )
          ) : (
            <Empty title="No participants enrolled" />
          )}
        </div>
      )}
    </Dialog>
  );
}
export function ProductEditor({
  school,
  product,
  mutate,
  onClose,
}: {
  school: Snapshot;
  product?: Product;
  mutate: Mutate;
  onClose: () => void;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const read = (key: string) => String(data.get(key) ?? "");
    setBusy(true);
    setError("");
    try {
      await mutate({
        type: "product",
        product: {
          id: product?.id ?? crypto.randomUUID(),
          name: read("name"),
          discipline: read("discipline") as Product["discipline"],
          imageUrl: read("imageUrl"),
          minAge: Number(read("minAge")),
          maxAge: Number(read("maxAge")),
          durations: read("durations").split(",").map(Number),
          base: Math.round(Number(read("base")) * 100),
          additional: Math.round(Number(read("additional")) * 100),
          earliest: minutes(read("earliest")),
          latest: minutes(read("latest")),
          maxParticipants: Number(read("max")),
          qualification: read("qualification"),
        },
      });
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      title={product?.name ?? "New private lesson"}
      subtitle="Configure durations, price and qualification requirements."
      onClose={onClose}
      drawer
    >
      <form className="dialog-form" onSubmit={save}>
        <div className="form-grid">
          <Field label="Lesson name" wide>
            <input name="name" required defaultValue={product?.name} />
          </Field>
          <Field label="Photo URL (optional)" wide>
            <input
              name="imageUrl"
              type="url"
              placeholder="https://…"
              defaultValue={product?.imageUrl}
            />
          </Field>
          <Field label="Minimum age">
            <input
              name="minAge"
              type="number"
              min={3}
              max={110}
              defaultValue={product?.minAge ?? 3}
              required
            />
          </Field>
          <Field label="Maximum age">
            <input
              name="maxAge"
              type="number"
              min={3}
              max={110}
              defaultValue={product?.maxAge ?? 110}
              required
            />
          </Field>
          <Field label="Sport">
            <select name="discipline" defaultValue={product?.discipline}>
              {disciplines.map(labelOption)}
            </select>
          </Field>
          <Field label="Required qualification">
            <select name="qualification" defaultValue={product?.qualification}>
              {qualifications.map(labelOption)}
            </select>
          </Field>
          <Field label="Durations in minutes, separated by commas" wide>
            <input
              name="durations"
              required
              defaultValue={product?.durations.join(", ") ?? "60, 90, 120"}
            />
          </Field>
          <Field label="Base per hour (€)">
            <input
              name="base"
              type="number"
              min=".01"
              step=".01"
              required
              defaultValue={(product?.base ?? 6500) / 100}
            />
          </Field>
          <Field label="Additional participant per hour (€)">
            <input
              name="additional"
              type="number"
              min="0"
              step=".01"
              required
              defaultValue={(product?.additional ?? 1600) / 100}
            />
          </Field>
          <Field label="Earliest start">
            <input
              name="earliest"
              type="time"
              required
              defaultValue={clock(product?.earliest ?? school.settings.open)}
            />
          </Field>
          <Field label="Latest finish">
            <input
              name="latest"
              type="time"
              required
              defaultValue={clock(product?.latest ?? school.settings.close)}
            />
          </Field>
          <Field label="Maximum participants">
            <input
              name="max"
              type="number"
              min={1}
              max={20}
              required
              defaultValue={product?.maxParticipants ?? 6}
            />
          </Field>
        </div>
        <ErrorText error={error} />
        <footer className="dialog-actions">
          <Button type="submit" disabled={busy}>
            Save private lesson
          </Button>
        </footer>
      </form>
    </Dialog>
  );
}
