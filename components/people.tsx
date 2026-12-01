"use client";
import { CustomerStatement } from "./customer-statement";
import { useUi } from "@/components/app-language";
import { BlockTimeDialog } from "./block-dialogs";
import { LanguageFlags, SymbolMark, SymbolMarks } from "./instructor-marks";
import { Ban } from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  ArrowUpRight,
  CalendarCheck2,
  CalendarDays,
  CalendarMinus,
  CalendarX2,
  CircleMinus,
  Clock3,
  ClockAlert,
  Plus,
  Users,
} from "lucide-react";
import {
  active,
  allocation,
  ageGroups,
  disciplines,
  fullName,
  clock,
  euro,
  formatDay,
  languageNames,
  languages,
  lessonName,
  levels,
  minutes,
  paymentInfo,
  qualifications,
  type Customer,
  type Instructor,
  type Language,
  type Person,
  type Snapshot,
  isPaidBlock,
  memberships,
  type Block,
  type Membership,
  spokenLanguages,
  spokenLanguageNames,
} from "@/lib/model";
import { assignments } from "@/lib/rules";
import { instructorDayStatus } from "@/lib/instructor-absences";
import { isAwaitingCheckout } from "@/lib/office-model";
import { errorMessage, type Mutate } from "@/lib/client";
import {
  Avatar,
  Badge,
  Button,
  Dialog,
  Empty,
  ErrorText,
  Field,
  Pager,
  labelOption,
  Searchbox,
} from "./ui";
import {
  emptyPerson,
  LanguageSelect,
  PersonFields,
  NameFields,
  TaxCodeField,
} from "./booking";

export function Customers({
  school,
  onOpen,
  onNew,
}: {
  school: Snapshot;
  onOpen: (id: string) => void;
  onNew: () => void;
}) {
  const { tr } = useUi();
  const [query, setQuery] = useState("");
  const [language, setLanguage] = useState("");
  const [page, setPage] = useState(0);
  const customers = school.customers
    .filter(
      (c) =>
        (!language || c.language === language) &&
        [
          c.name,
          c.email,
          c.phone,
          c.taxCode ?? "",
          ...c.family.map((p) => p.name),
        ]
          .join(" ")
          .toLowerCase()
          .includes(query.toLowerCase()),
    )
    .toSorted(
      (a, b) => a.name.localeCompare(b.name) || a.email.localeCompare(b.email),
    );
  const size = 20,
    current = Math.min(
      page,
      Math.max(0, Math.ceil(customers.length / size) - 1),
    );
  const bookings = new Map<string, number>();
  for (const r of school.reservations)
    if (!isAwaitingCheckout(school, r.id))
      bookings.set(r.customerId, (bookings.get(r.customerId) ?? 0) + 1);
  return (
    <>
      <header className="page-heading">
        <div>
          <h1>{tr("Customers")}</h1>
          <p>{tr("Customer records, family members and booking history.")}</p>
        </div>
        <Button onClick={onNew}>
          <Plus size={17} /> {tr("Register customer")}
        </Button>
      </header>
      <section className="panel table-panel">
        <header className="panel-header">
          <div>
            <h2>
              {tr("Customer directory")}{" "}
              <span className="count">{school.customers.length}</span>
            </h2>
            <p>
              {tr(
                "Search by guest, family member, email, phone or Codice fiscale",
              )}
            </p>
          </div>
          <span className="tile-icon blue">
            <Users size={18} />
          </span>
        </header>
        <div className="table-filters">
          <Searchbox
            value={query}
            onChange={(q) => {
              setQuery(q);
              setPage(0);
            }}
            placeholder={tr("Search customers…")}
          />
          <select
            aria-label={tr("Customer language")}
            value={language}
            onChange={(e) => {
              setLanguage(e.target.value);
              setPage(0);
            }}
          >
            <option value="">{tr("All languages")}</option>
            {languages.map((l) => (
              <option key={l} value={l}>
                {tr(languageNames[l])}
              </option>
            ))}
          </select>
        </div>
        {customers.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>{tr("Customer")}</th>
                  <th className="customer-tax-heading">
                    {tr("Codice fiscale")}
                  </th>
                  <th>{tr("Phone")}</th>
                  <th>{tr("Language")}</th>
                  <th>{tr("Family members")}</th>
                  <th>{tr("Reservations")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {customers
                  .slice(current * size, (current + 1) * size)
                  .map((c, i) => (
                    <tr key={c.id} onClick={() => onOpen(c.id)}>
                      <td>
                        <button
                          className="table-person"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpen(c.id);
                          }}
                        >
                          <Avatar name={c.name} color={i % 8} />
                          <span>
                            <strong>{c.name}</strong>
                            <small>{c.email}</small>
                          </span>
                        </button>
                      </td>
                      <td>
                        {c.taxCode ? (
                          <code className="customer-tax-code">{c.taxCode}</code>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>{c.phone || "—"}</td>
                      <td>{tr(languageNames[c.language])}</td>
                      <td>{c.family.length}</td>
                      <td>{bookings.get(c.id) ?? 0}</td>
                      <td>
                        <ArrowUpRight size={15} />
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title={tr("No matching customers")} />
        )}
        <Pager
          page={current}
          count={customers.length}
          size={size}
          onChange={setPage}
        />
      </section>
    </>
  );
}
export function CustomerEditor({
  school,
  customer,
  mutate,
  onClose,
  onBooking,
}: {
  school: Snapshot;
  customer?: Customer;
  mutate: Mutate;
  onClose: () => void;
  onBooking: (id: string) => void;
}) {
  const { tr, language: uiLocale } = useUi();
  const [language, setLanguage] = useState(customer?.language ?? "en");
  const [family, setFamily] = useState<Person[]>(customer?.family ?? []);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState("Profile");
  const history = school.reservations
    .filter(
      (r) => r.customerId === customer?.id && !isAwaitingCheckout(school, r.id),
    )
    .toSorted((a, b) => b.date.localeCompare(a.date));
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      await mutate({
        type: "customer",
        customer: {
          id: customer?.id ?? crypto.randomUUID(),
          ...fullName(
            String(data.get("firstName")),
            String(data.get("lastName")),
          ),
          taxCode: String(data.get("taxCode") ?? ""),
          email: String(data.get("email")),
          phone: String(data.get("phone")),
          notes: String(data.get("notes")),
          address: {
            street: String(data.get("street") ?? ""),
            zip: String(data.get("zip") ?? ""),
            city: String(data.get("city") ?? ""),
            country: String(data.get("country") ?? ""),
          },
          language,
          family,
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
      title={customer?.name ?? tr("Register customer")}
      subtitle={
        customer?.email ??
        tr("Create a profile for the person paying for lessons.")
      }
      onClose={onClose}
      drawer
    >
      {customer && (
        <nav className="tabs">
          {["Profile", "Reservations", "Statement"].map((t) => (
            <button
              key={t}
              className={t === tab ? "selected" : ""}
              onClick={() => setTab(t)}
            >
              {tr(t)}
            </button>
          ))}
        </nav>
      )}
      {tab === "Profile" && (
        <form className="dialog-form" onSubmit={save}>
          <div className="form-grid">
            <NameFields person={customer} />
            <TaxCodeField value={customer?.taxCode} />
            <Field label={tr("Email")}>
              <input
                type="email"
                name="email"
                defaultValue={customer?.email}
                required
              />
            </Field>
            <Field label={tr("Phone")}>
              <input name="phone" defaultValue={customer?.phone} />
            </Field>
            <Field label={tr("Preferred language")}>
              <LanguageSelect value={language} onChange={setLanguage} />
            </Field>
          </div>
          <h3>{tr("Residence")}</h3>
          <div className="form-grid">
            <Field label={tr("Street")}>
              <input
                name="street"
                autoComplete="street-address"
                maxLength={80}
                defaultValue={customer?.address?.street}
              />
            </Field>
            <Field label={tr("Postal code")}>
              <input
                name="zip"
                autoComplete="postal-code"
                maxLength={12}
                defaultValue={customer?.address?.zip}
              />
            </Field>
            <Field label={tr("Town")}>
              <input
                name="city"
                autoComplete="address-level2"
                maxLength={60}
                defaultValue={customer?.address?.city}
              />
            </Field>
            <Field label={tr("Country")}>
              <input
                name="country"
                autoComplete="country-name"
                maxLength={60}
                defaultValue={customer?.address?.country}
              />
            </Field>
          </div>
          <div className="inline-heading">
            <h3>{tr("Family members")}</h3>
            <Button
              variant="outline"
              size="small"
              onClick={() => setFamily([...family, emptyPerson(language, 10)])}
            >
              <Plus size={15} /> {tr("Add family member")}
            </Button>
          </div>
          {family.map((person, n) => (
            <PersonFields
              key={n}
              index={n}
              person={person}
              onChange={(p) =>
                setFamily(family.map((x, i) => (i === n ? p : x)))
              }
              onRemove={() => setFamily(family.filter((_, i) => i !== n))}
            />
          ))}
          {!family.length && (
            <p className="muted">{tr("No family members on this profile.")}</p>
          )}
          <Field label={tr("Internal notes")}>
            <textarea name="notes" defaultValue={customer?.notes} rows={3} />
          </Field>
          <ErrorText error={error} />
          <footer className="dialog-actions">
            <Button type="submit" disabled={busy}>
              {customer ? tr("Save customer") : tr("Register customer")}
            </Button>
          </footer>
        </form>
      )}
      {tab === "Reservations" && (
        <div className="dialog-form">
          {history.length ? (
            history.map((r) => (
              <button
                className="mini-row"
                key={r.id}
                onClick={() => onBooking(r.id)}
              >
                <span>
                  <strong>{tr(lessonName(school, r))}</strong>
                  <small>
                    {r.id} · {formatDay(r.date, undefined, uiLocale)} ·{" "}
                    {euro(r.total, uiLocale)}
                  </small>
                </span>
                <Badge value={r.status} />
              </button>
            ))
          ) : (
            <Empty title={tr("No reservations yet")} />
          )}
        </div>
      )}
      {tab === "Statement" && customer && (
        <CustomerStatement
          school={school}
          customer={customer}
          onBooking={onBooking}
        />
      )}
    </Dialog>
  );
}

const instructorStatuses = {
  scheduled: { label: "Scheduled today", icon: CalendarCheck2 },
  partial: { label: "Partial absence", icon: ClockAlert },
  absent: { label: "Absent", icon: CalendarX2 },
  "off-duty": { label: "Off duty", icon: CalendarMinus },
  inactive: { label: "Inactive", icon: CircleMinus },
} as const;

export function Instructors({
  school,
  onOpen,
  onNew,
}: {
  school: Snapshot;
  onOpen: (id: string) => void;
  onNew: () => void;
}) {
  const { tr, language } = useUi();
  const [search, setSearch] = useState("");
  const [discipline, setDiscipline] = useState("");
  const [activeOnly, setActive] = useState(true);
  const [absencesOnly, setAbsencesOnly] = useState(false);
  const day = school.settings.demoDate;
  const activeCount = school.instructors.filter((i) => i.active).length;
  const formatHours = new Intl.NumberFormat(language, {
    maximumFractionDigits: 2,
  });
  const searchTerm = search.trim().toLowerCase();
  const matching = school.instructors
    .filter(
      (i) =>
        (!activeOnly || i.active) &&
        (!discipline || i.disciplines.some((d) => d === discipline)) &&
        (i.name + " " + (i.taxCode ?? "")).toLowerCase().includes(searchTerm),
    )
    .map((instructor) => ({
      instructor,
      availability: instructorDayStatus(instructor, day),
    }));
  const absences = matching.filter(
    ({ availability }) => "absent" in availability,
  );
  const list = absencesOnly ? absences : matching;
  return (
    <>
      <header className="page-heading">
        <div>
          <h1>{tr("Instructors")}</h1>
          <p>{tr("Manage your teaching team, working hours and absences.")}</p>
        </div>
        <Button onClick={onNew}>
          <Plus size={17} /> {tr("Add instructor")}
        </Button>
      </header>
      <div
        className="panel instructor-tools"
        role="group"
        aria-label={tr("Instructor filters")}
      >
        <div className="instructor-search">
          <Searchbox
            value={search}
            onChange={setSearch}
            placeholder="Search instructors…"
          />
          <select
            aria-label={tr("Discipline")}
            value={discipline}
            onChange={(e) => setDiscipline(e.target.value)}
          >
            <option value="">{tr("All disciplines")}</option>
            {disciplines.map(labelOption)}
          </select>
        </div>
        <div className="instructor-filters">
          <div className="segmented instructor-attendance">
            <button
              type="button"
              className={!absencesOnly ? "selected" : ""}
              aria-pressed={!absencesOnly}
              onClick={() => setAbsencesOnly(false)}
            >
              {tr("All statuses")}
            </button>
            <button
              type="button"
              className={absencesOnly ? "selected" : ""}
              aria-pressed={absencesOnly}
              onClick={() => setAbsencesOnly(true)}
            >
              {tr("Absences today")} <span>{absences.length}</span>
            </button>
          </div>
          <label className="check instructor-active-filter">
            <input
              type="checkbox"
              checked={activeOnly}
              onChange={(e) => setActive(e.target.checked)}
            />
            {tr("Active only")}
          </label>
          <span className="instructor-active-count">
            {tr("{active} of {total} active", {
              active: activeCount,
              total: school.instructors.length,
            })}
          </span>
        </div>
      </div>
      <div className="people-grid instructor-grid">
        {list.map(({ instructor: i, availability }) => {
          const assigned = assignments(school, i.id, day).reduce(
            (sum, lesson) => sum + lesson.duration,
            0,
          );
          const { label, icon: StatusIcon } =
            instructorStatuses[availability.status];
          let hours = "";
          if (availability.status === "scheduled") {
            hours =
              clock(availability.shift.start) +
              "–" +
              clock(availability.shift.end);
          } else if (availability.status === "absent") {
            hours = tr("Full shift");
          } else if (availability.status === "partial") {
            hours = availability.absent
              .map(({ start, end }) => clock(start) + "–" + clock(end))
              .join(", ");
          }
          return (
            <button
              type="button"
              className="panel instructor-card"
              data-status={availability.status}
              key={i.id}
              onClick={() => onOpen(i.id)}
            >
              <span className="instructor-card-header">
                <Avatar name={i.name} color={i.color} size="large" />
                <span className="instructor-status">
                  <StatusIcon size={15} aria-hidden />
                  {tr(label)}
                </span>
              </span>
              <span className="instructor-card-name">
                <strong>{i.name}</strong>
                <ArrowUpRight size={16} aria-hidden />
              </span>
              <span className="instructor-card-disciplines">
                {i.disciplines.map((value) => tr(value)).join(" · ")} ·{" "}
                <LanguageFlags languages={i.languages} />
                <SymbolMarks
                  symbols={school.settings.symbols}
                  assigned={i.symbols}
                />
              </span>
              <span className="instructor-card-hours">
                {hours && (
                  <span>
                    <span>
                      {tr(
                        availability.status === "scheduled"
                          ? "Shift"
                          : "Absent hours",
                      )}
                    </span>
                    <strong>{hours}</strong>
                  </span>
                )}
                <span className="instructor-card-assigned">
                  <Clock3 size={14} aria-hidden />
                  {tr("{hours} h assigned", {
                    hours: formatHours.format(assigned / 60),
                  })}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      {!list.length && (
        <Empty
          title={tr(
            absencesOnly
              ? "No matching absences today"
              : "No matching instructors",
          )}
        />
      )}
    </>
  );
}
const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export function InstructorEditor({
  school,
  person,
  mutate,
  onClose,
  onBooking,
}: {
  school: Snapshot;
  person?: Instructor;
  mutate: Mutate;
  onClose: () => void;
  onBooking: (id: string) => void;
}) {
  const { tr, language: uiLocale } = useUi();
  const [blocking, setBlocking] = useState(false);
  const [tab, setTab] = useState("Profile");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lessons = person
    ? school.reservations
        .filter(
          (r) =>
            active(r) &&
            allocation(school, r) === person.id &&
            r.date >= school.settings.demoDate,
        )
        .toSorted((a, b) => a.date.localeCompare(b.date) || a.start - b.start)
    : [];
  async function run(action: Parameters<Mutate>[0], close = false) {
    setBusy(true);
    setError("");
    try {
      await mutate(action);
      if (close) onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const read = (name: string) => String(data.get(name) ?? "");
    const shifts = dayNames.flatMap((_, weekday) => {
      if (!data.get("day" + weekday)) return [];
      const start = minutes(read("start" + weekday)),
        end = minutes(read("end" + weekday));
      const breakStart = read("breakStart" + weekday),
        breakEnd = read("breakEnd" + weekday);
      return [
        {
          weekday,
          start,
          end,
          breaks:
            breakStart && breakEnd
              ? [{ start: minutes(breakStart), end: minutes(breakEnd) }]
              : [],
        },
      ];
    });
    void run(
      {
        type: "instructor",
        instructor: {
          id: person?.id ?? crypto.randomUUID(),
          ...fullName(read("firstName"), read("lastName")),
          taxCode: read("taxCode"),
          email: read("email"),
          phone: read("phone"),
          specializations: read("specializations"),
          preferredLessonIds: data.getAll("preferredLesson").map(String),
          hourlyRate: Math.round(Number(read("hourlyRate")) * 100),
          color: person?.color ?? school.instructors.length % 8,
          active: !!data.get("active"),
          disciplines: data.getAll("discipline") as Instructor["disciplines"],
          languages: data.getAll("language") as Language[],
          qualifications: data.getAll("qualification").map(String),
          ageGroups: data.getAll("ageGroup") as Instructor["ageGroups"],
          levels: data.getAll("level") as Instructor["levels"],
          locations: data.getAll("location").map(String),
          shifts,
          blocks: person?.blocks ?? [],
          symbols: data.getAll("symbols").map(String),
          membership: String(data.get("membership") ?? "Member") as Membership,
        },
      },
      true,
    );
  }
  return (
    <Dialog
      title={person?.name ?? tr("Add instructor")}
      subtitle={
        person?.specializations ??
        tr("Add a teaching profile and working hours.")
      }
      onClose={onClose}
      drawer
    >
      {person && (
        <nav className="tabs">
          {["Profile", "Absences", "Upcoming"].map((t) => (
            <button
              key={t}
              className={tab === t ? "selected" : ""}
              onClick={() => {
                setTab(t);
                setError("");
              }}
            >
              {tr(t)}
            </button>
          ))}
        </nav>
      )}
      {tab === "Profile" && (
        <form className="dialog-form" onSubmit={save}>
          <div className="form-grid">
            <NameFields person={person} />
            <TaxCodeField value={person?.taxCode} />
            <Field label={tr("Email")}>
              <input
                name="email"
                type="email"
                defaultValue={person?.email}
                required
              />
            </Field>
            <Field label={tr("Phone")}>
              <input name="phone" defaultValue={person?.phone} />
            </Field>
            <Field label={tr("Instructor settlement rate (€ / hour)")}>
              <input
                type="number"
                name="hourlyRate"
                min="0"
                step=".01"
                defaultValue={(person?.hourlyRate ?? 0) / 100}
              />
            </Field>
            <Field label={tr("Specializations")}>
              <input
                name="specializations"
                defaultValue={person?.specializations}
              />
            </Field>
          </div>
          <Checks
            title={tr("Disciplines")}
            name="discipline"
            options={[...disciplines]}
            checked={person?.disciplines ?? ["Ski"]}
          />
          <Checks
            title={tr("Languages")}
            name="language"
            options={[...spokenLanguages]}
            checked={person?.languages ?? ["en"]}
            labels={spokenLanguageNames}
          />
          <Checks
            title={tr("Qualifications")}
            name="qualification"
            options={qualifications}
            checked={person?.qualifications ?? ["Level 1"]}
          />
          <Checks
            title={tr("Age groups")}
            name="ageGroup"
            options={[...ageGroups]}
            checked={person?.ageGroups ?? [...ageGroups]}
          />
          <Checks
            title={tr("Skill levels")}
            name="level"
            options={[...levels]}
            checked={person?.levels ?? [...levels]}
          />
          <Checks
            title={tr("Working locations")}
            name="location"
            options={school.settings.locations.map((l) => l.id)}
            labels={Object.fromEntries(
              school.settings.locations.map((l) => [l.id, l.name]),
            )}
            checked={person?.locations ?? [school.settings.locations[0].id]}
          />
          <Checks
            title={tr("Preferred lessons for auto-assignment")}
            name="preferredLesson"
            options={[...school.products, ...school.courses].map(
              (lesson) => lesson.id,
            )}
            labels={Object.fromEntries(
              [...school.products, ...school.courses].map((lesson) => [
                lesson.id,
                tr(lesson.name),
              ]),
            )}
            checked={person?.preferredLessonIds ?? []}
          />
          <h3>{tr("Working hours")}</h3>
          <div className="shifts">
            <div>
              <strong>{tr("Day")}</strong>
              <strong>{tr("Start")}</strong>
              <strong>{tr("End")}</strong>
              <strong>{tr("Break from")}</strong>
              <strong>{tr("Break to")}</strong>
            </div>
            {dayNames.map((d, n) => {
              const sh = person?.shifts.find((s) => s.weekday === n);
              return (
                <div key={d}>
                  <label className="check">
                    <input
                      type="checkbox"
                      name={"day" + n}
                      defaultChecked={!person || !!sh}
                    />
                    {tr(d)}
                  </label>
                  {[
                    ["start", sh?.start ?? 540],
                    ["end", sh?.end ?? 990],
                    [
                      "breakStart",
                      sh?.breaks[0]?.start ?? (!person ? 750 : NaN),
                    ],
                    ["breakEnd", sh?.breaks[0]?.end ?? (!person ? 810 : NaN)],
                  ].map(([key, value]) => (
                    <input
                      key={key}
                      aria-label={d + " " + key}
                      name={key + String(n)}
                      type="time"
                      defaultValue={
                        Number.isFinite(value) ? clock(Number(value)) : ""
                      }
                    />
                  ))}
                </div>
              );
            })}
          </div>
          {!!school.settings.symbols?.length && (
            <fieldset className="symbol-picker">
              <legend>{tr("Instructor symbols")}</legend>
              {school.settings.symbols.map((symbol) => (
                <label key={symbol.id}>
                  <input
                    type="checkbox"
                    name="symbols"
                    value={symbol.id}
                    defaultChecked={person?.symbols?.includes(symbol.id)}
                  />
                  <SymbolMark symbol={symbol} />
                  {symbol.name}
                </label>
              ))}
            </fieldset>
          )}
          <Field label={tr("Relationship with the school")}>
            <select
              name="membership"
              defaultValue={person?.membership ?? "Member"}
            >
              {memberships.map(labelOption)}
            </select>
          </Field>
          <label className="check">
            <input
              type="checkbox"
              name="active"
              defaultChecked={person?.active ?? true}
            />{" "}
            {tr("Active instructor")}
          </label>
          <ErrorText error={error} />
          <footer className="dialog-actions">
            <Button type="submit" disabled={busy}>
              {tr("Save instructor")}
            </Button>
          </footer>
        </form>
      )}
      {tab === "Absences" && person && (
        <div className="dialog-form">
          <Button onClick={() => setBlocking(true)}>
            <Ban size={15} aria-hidden /> {tr("Block time")}
          </Button>
          <BlockList
            blocks={person.blocks}
            busy={busy}
            onRemove={(ids) =>
              void run({
                type: "remove-blocks",
                instructorId: person.id,
                ids,
              })
            }
          />
          {blocking && (
            <BlockTimeDialog
              school={school}
              mutate={mutate}
              draft={{ instructorId: person.id }}
              onClose={() => setBlocking(false)}
            />
          )}
        </div>
      )}
      {tab === "Upcoming" && (
        <div className="dialog-form">
          <div className="payment-totals">
            <div>
              <small>
                <CalendarDays size={14} /> {tr("Upcoming reservations")}
              </small>
              <strong>{lessons.length}</strong>
            </div>
            <div>
              <small>
                <Clock3 size={14} /> {tr("Assigned today")}
              </small>
              <strong>
                {person
                  ? assignments(
                      school,
                      person.id,
                      school.settings.demoDate,
                    ).reduce((n, l) => n + l.duration, 0) / 60
                  : 0}
                {tr("h")}
              </strong>
            </div>
          </div>
          {lessons.length ? (
            lessons.map((r) => (
              <button
                className="mini-row"
                key={r.id}
                onClick={() => onBooking(r.id)}
              >
                <span>
                  <strong>{tr(lessonName(school, r))}</strong>
                  <small>
                    {formatDay(r.date, undefined, uiLocale)} · {clock(r.start)}
                  </small>
                </span>
                <Badge value={paymentInfo(school, r).status} />
              </button>
            ))
          ) : (
            <Empty title={tr("No upcoming lessons")} />
          )}
        </div>
      )}
    </Dialog>
  );
}
export function Checks({
  title,
  name,
  options,
  checked,
  labels,
}: {
  title: string;
  name: string;
  options: string[];
  checked: string[];
  labels?: Record<string, string>;
}) {
  const { tr } = useUi();
  return (
    <fieldset className="checks">
      <legend>{title}</legend>
      {options.map((option) => (
        <label className="check" key={option}>
          <input
            type="checkbox"
            name={name}
            value={option}
            defaultChecked={checked.includes(option)}
          />
          {tr(labels?.[option] ?? option)}
        </label>
      ))}
    </fieldset>
  );
}

/** Blocks of one instructor with counts and multiple deletion. */
function BlockList({
  blocks,
  busy,
  onRemove,
}: {
  blocks: Block[];
  busy: boolean;
  onRemove: (ids: string[]) => void;
}) {
  const { tr, language } = useUi();
  const [chosen, setChosen] = useState<string[]>([]);
  const sorted = blocks.toSorted(
    (a, b) => a.date.localeCompare(b.date) || a.start - b.start,
  );
  const selected = chosen.filter((id) => blocks.some((b) => b.id === id));
  const absences = new Set(
    blocks.filter((b) => b.kind === "Absent").map((b) => b.date),
  ).size;
  const duty = blocks
    .filter(isPaidBlock)
    .reduce((sum, b) => sum + b.end - b.start, 0);
  if (!blocks.length) return <Empty title={tr("No scheduled absences")} />;
  return (
    <>
      <p className="muted">
        {tr("{absences} days absent · {hours} h of paid duties", {
          absences,
          hours: duty / 60,
        })}
      </p>
      <div className="block-tools">
        <label className="check">
          <input
            type="checkbox"
            checked={selected.length === blocks.length}
            onChange={(e) =>
              setChosen(e.target.checked ? blocks.map((b) => b.id) : [])
            }
          />{" "}
          {tr("Select all")}
        </label>
        <Button
          variant="outline"
          size="small"
          disabled={busy || !selected.length}
          onClick={() => {
            onRemove(selected);
            setChosen([]);
          }}
        >
          {tr("Delete selected ({count})", { count: selected.length })}
        </Button>
      </div>
      <div className="block-list">
        {sorted.map((b) => (
          <label className="mini-row" key={b.id}>
            <input
              type="checkbox"
              checked={selected.includes(b.id)}
              onChange={() =>
                setChosen(
                  selected.includes(b.id)
                    ? selected.filter((id) => id !== b.id)
                    : [...selected, b.id],
                )
              }
            />
            <span>
              <strong>
                {tr(b.kind ?? "Unavailable")}
                {b.reason !== b.kind ? " · " + b.reason : ""}
              </strong>
              <small>
                {formatDay(
                  b.date,
                  { weekday: "short", day: "numeric", month: "short" },
                  language,
                )}{" "}
                · {clock(b.start)}–{clock(b.end)}
              </small>
            </span>
          </label>
        ))}
      </div>
    </>
  );
}
