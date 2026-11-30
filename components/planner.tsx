"use client";
import { useUi } from "@/components/app-language";
import { useId, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  DndContext,
  useDraggable,
  useDroppable,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  pointerWithin,
  rectIntersection,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  ScanLine,
  Monitor,
  ChevronLeft,
  Check,
  ChevronRight,
  CalendarDays,
  GripVertical,
  Plus,
  SlidersHorizontal,
  Sparkles,
  TriangleAlert,
  PanelRightClose,
  PanelRightOpen,
} from "lucide-react";
import {
  active,
  disciplines,
  clock,
  formatDay,
  languageNames,
  languages,
  lessonName,
  qualifications,
  privateSessions,
  planningRange,
  clampDate,
  shiftDate,
  weekday,
  type Instructor,
  type Snapshot,
  type Reservation,
} from "@/lib/model";
import { isAwaitingCheckout } from "@/lib/office-model";
import { recommendations, schedulingWarning } from "@/lib/rules";
import { errorMessage, type Mutate } from "@/lib/client";
import {
  Avatar,
  Button,
  Dialog,
  Empty,
  ErrorText,
  Field,
  Searchbox,
  cn,
} from "./ui";
import type { Draft } from "./booking";
import { PlannerTimeline } from "./planner-timeline";
import { useRomeMinutes } from "./display-board";
type Slot = { instructorId: string; start: number; date: string };
type Entry = {
  id: string;
  label: string;
  subtitle: string;
  start: number;
  duration: number;
  kind: string;
  draggable: boolean;
  delivered?: boolean;
  warning?: string | null;
  courseId?: string;
  reservationId?: string;
};
/**
 * One drop target per instructor day keeps a 150-instructor board fast; the
 * drop position picks the start time.
 */
function PlanTrack({
  instructorId,
  date,
  children,
}: {
  instructorId: string;
  date: string;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: instructorId + "|" + date,
    data: { instructorId, date },
  });
  return (
    <div ref={setNodeRef} className={cn("plan-track", isOver && "over")}>
      {children}
    </div>
  );
}
function DropCell({
  slot,
  onNew,
  blocked,
  covered,
  ariaLabel,
}: {
  slot: Slot;
  onNew: () => void;
  blocked: boolean;
  covered: boolean;
  ariaLabel: string;
}) {
  return (
    <button
      type="button"
      data-instructor={slot.instructorId}
      data-start={slot.start}
      className={cn("plan-cell", blocked && "blocked")}
      disabled={blocked || covered}
      aria-label={ariaLabel}
      onClick={onNew}
    >
      {!blocked && !covered && <Plus size={14} />}
    </button>
  );
}
function Lesson({
  entry,
  min,
  max,
  onOpen,
  onResize,
}: {
  entry: Entry;
  min: number;
  max: number;
  onOpen: () => void;
  onResize: (duration: number) => Promise<void>;
}) {
  const { tr } = useUi();
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({
      id: entry.id,
      disabled: !entry.draggable,
      data: { lesson: true },
    });
  const resizing = useRef<{ x: number; scale: number } | null>(null);
  const [stretch, setStretch] = useState(0);
  const left = (100 * (Math.max(entry.start, min) - min)) / (max - min);
  const width =
    (100 *
      (Math.min(entry.start + entry.duration + stretch, max) -
        Math.max(entry.start, min))) /
    (max - min);
  if (width <= 0) return null;
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "lesson",
        entry.kind,
        entry.warning && "lesson-warning",
        isDragging && "dragging",
      )}
      style={{
        left: left + "%",
        width: width + "%",
        transform: transform
          ? `translate3d(${transform.x}px,${transform.y}px,0)`
          : undefined,
      }}
      title={entry.warning ?? entry.label}
    >
      <button className="lesson-main" onClick={onOpen}>
        <strong>
          {entry.warning && <TriangleAlert size={11} />}
          {entry.delivered && (
            <Check size={13} aria-label={tr("Completed")} />
          )}{" "}
          {entry.label}
        </strong>
        <small>
          {clock(entry.start)} · {entry.subtitle}
        </small>
      </button>
      {entry.draggable && (
        <>
          <button
            className="lesson-grip"
            {...attributes}
            {...listeners}
            aria-label={tr("Move {name}", { name: entry.label })}
          >
            <GripVertical size={13} />
          </button>
          <button
            className="resize-grip"
            aria-label={tr("Resize {name}", { name: entry.label })}
            title={tr("Drag to change duration, or use arrow keys")}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              resizing.current = {
                x: e.clientX,
                scale:
                  (max - min) /
                  (e.currentTarget.closest(".plan-track")?.clientWidth ?? 1),
              };
            }}
            onPointerMove={(e) => {
              if (resizing.current)
                setStretch(
                  Math.max(
                    30 - entry.duration,
                    Math.round(
                      ((e.clientX - resizing.current.x) *
                        resizing.current.scale) /
                        15,
                    ) * 15,
                  ),
                );
            }}
            onPointerUp={(e) => {
              const state = resizing.current;
              resizing.current = null;
              setStretch(0);
              if (state) {
                const delta =
                  Math.round(((e.clientX - state.x) * state.scale) / 15) * 15;
                if (delta) void onResize(Math.max(30, entry.duration + delta));
              }
            }}
            onPointerCancel={() => {
              resizing.current = null;
              setStretch(0);
            }}
            onKeyDown={(e) => {
              if (["ArrowRight", "ArrowLeft"].includes(e.key)) {
                e.preventDefault();
                void onResize(
                  Math.max(
                    30,
                    entry.duration + (e.key === "ArrowRight" ? 15 : -15),
                  ),
                );
              }
            }}
          />
        </>
      )}
    </div>
  );
}
export function Planner({
  school,
  mutate,
  onNew,
  onOpen,
  onCourse,
  notify,
}: {
  school: Snapshot;
  mutate: Mutate;
  onNew: (draft: Draft) => void;
  onOpen: (id: string) => void;
  onCourse: (id: string) => void;
  notify: (message: string, isError?: boolean) => void;
}) {
  const { tr, language: uiLocale } = useUi();
  const today = school.settings.demoDate;
  const range = planningRange(school.settings, today);
  const [requestedDay, setDay] = useState(today);
  const now = useRomeMinutes();
  const day = clampDate(requestedDay, range);
  const [mode, setMode] = useState<"Day" | "Week">("Day");
  const [detailed, setDetailed] = useState(false);
  const [queue, setQueue] = useState(true);
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState(false);
  const [discipline, setDiscipline] = useState("");
  const [language, setLanguage] = useState("");
  const [qualification, setQualification] = useState("");
  const [location, setLocation] = useState("");
  const [busy, setBusy] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);
  const scrollPane = useRef<HTMLDivElement>(null);
  const viewportId = useId();
  const filtersId = useId();
  const queueId = useId();
  const activeFilters = [discipline, language, qualification, location].filter(
    Boolean,
  ).length;
  const customers = useMemo(
    () => new Map(school.customers.map((c) => [c.id, c.name])),
    [school.customers],
  );
  const instructors = school.instructors.filter(
    (i) =>
      i.active &&
      i.name.toLowerCase().includes(search.toLowerCase()) &&
      (!discipline || i.disciplines.some((d) => d === discipline)) &&
      (!language || i.languages.some((l) => l === language)) &&
      (!qualification || i.qualifications.includes(qualification)) &&
      (!location || i.locations.includes(location)),
  );
  const pending = school.reservations
    .filter(
      (r) =>
        !r.courseId &&
        !r.instructorId &&
        active(r) &&
        r.status !== "Completed" &&
        privateSessions(r).at(-1)!.date >= school.settings.demoDate &&
        !isAwaitingCheckout(school, r.id),
    )
    .sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
  const days =
    mode === "Day"
      ? [day]
      : Array.from({ length: 7 }, (_, n) =>
          shiftDate(day, n - ((weekday(day) + 6) % 7)),
        );
  const dateLabels = new Map(
    days.map((date) => [
      date,
      uiLocale === "en"
        ? date
        : formatDay(date, { day: "numeric", month: "long" }, uiLocale),
    ]),
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );
  const visibleDays = days.join(",");
  const entries = useMemo(() => {
    const result = new Map<string, Entry[]>();
    const shown = new Set(visibleDays.split(","));
    const first = visibleDays.slice(0, 10);
    const last = visibleDays.slice(-10);
    const deliveries = new Set(
      (school.office.deliveries ?? []).map(
        (item) => item.sessionId + "|" + item.date + "|" + item.start,
      ),
    );
    function add(key: string, e: Entry) {
      const list = result.get(key);
      if (list) list.push(e);
      else result.set(key, [e]);
    }
    for (const r of school.reservations)
      if (
        r.instructorId &&
        !r.courseId &&
        r.date <= last &&
        shiftDate(r.date, (r.packageDays ?? 1) - 1) >= first &&
        active(r)
      ) {
        const customer = customers.get(r.customerId) ?? r.id;
        const packageDays = r.packageDays ?? 1;
        const warning = schedulingWarning(school, r);
        for (const slot of privateSessions(r))
          if (shown.has(slot.date))
            add(r.instructorId + "|" + slot.date, {
              id: slot.id,
              label: customer,
              subtitle: r.discipline,
              start: slot.start,
              duration: slot.duration,
              reservationId: r.id,
              kind:
                r.status === "Pending"
                  ? "pending"
                  : r.discipline === "Snowboard"
                    ? "snowboard"
                    : "private",
              delivered:
                r.status === "Completed" ||
                deliveries.has(slot.id + "|" + slot.date + "|" + slot.start),
              draggable: r.status !== "Completed" && packageDays === 1,
              warning,
            });
      }
    for (const c of school.courses) {
      if (!c.instructorId || !c.published) continue;
      const slots = c.sessions.filter((slot) => shown.has(slot.date));
      if (!slots.length) continue;
      const warning =
        school.reservations
          .filter((r) => r.courseId === c.id)
          .map((r) => schedulingWarning(school, r))
          .find(Boolean) ?? null;
      for (const slot of slots)
        add(c.instructorId + "|" + slot.date, {
          id: slot.id,
          label: c.name,
          subtitle: "Group",
          start: slot.start,
          duration: slot.duration,
          kind: "group",
          delivered: deliveries.has(
            slot.id + "|" + slot.date + "|" + slot.start,
          ),
          draggable: false,
          courseId: c.id,
          warning,
        });
    }
    return result;
  }, [school, customers, visibleDays]);
  async function run(action: Parameters<Mutate>[0]) {
    setBusy(true);
    try {
      await mutate(action);
    } catch (e) {
      notify(errorMessage(e), true);
    } finally {
      setBusy(false);
    }
  }
  function change(id: string, slot: Slot, duration?: number) {
    const r = school.reservations.find((r) => r.id === id);
    if (r)
      return run({
        type: "schedule",
        id,
        date: slot.date,
        start: slot.start,
        duration: duration ?? r.duration,
        instructorId: slot.instructorId,
      });
    return Promise.resolve();
  }
  const min = Math.floor(school.settings.open / 30) * 30;
  const max = Math.ceil(school.settings.close / 30) * 30;
  function drop(event: DragEndEvent) {
    const target = event.over?.data.current as
      Pick<Slot, "instructorId" | "date"> | undefined;
    if (!target || !event.over || busy) return;
    const area = event.over.rect;
    const moved = event.active.rect.current.translated;
    const pointer = event.activatorEvent as PointerEvent | undefined;
    // Lessons keep their left edge as the start; queue cards follow the pointer.
    const isLesson = event.active.data.current?.lesson === true;
    const x =
      !isLesson && pointer && "clientX" in pointer
        ? pointer.clientX + event.delta.x
        : (moved?.left ?? area.left);
    const minute =
      min + ((x - area.left) / Math.max(area.width, 1)) * (max - min);
    const start = Math.min(
      max - 30,
      Math.max(min, Math.round(minute / 15) * 15),
    );
    void change(String(event.active.id), { ...target, start });
  }
  const slots = Array.from(
    { length: (max - min) / 30 },
    (_, i) => min + i * 30,
  );
  function track(i: Instructor, d: string) {
    const lessons = entries.get(i.id + "|" + d) ?? [];
    const shift = i.shifts.find((sh) => sh.weekday === weekday(d));
    const blocks = i.blocks.filter((b) => b.date === d);
    return (
      <PlanTrack key={d} instructorId={i.id} date={d}>
        {d === today && now !== null && now > min && now < max && (
          <i
            className="plan-now"
            aria-hidden
            style={{ left: (100 * (now - min)) / (max - min) + "%" }}
          />
        )}
        <div
          className="plan-cells"
          style={{ gridTemplateColumns: `repeat(${slots.length},1fr)` }}
        >
          {slots.map((start) => {
            const covered = lessons.some(
              (l) => l.start <= start && l.start + l.duration >= start + 30,
            );
            const intersects = (b: { start: number; end: number }) =>
              b.start < start + 30 && start < b.end;
            const blocked =
              !shift ||
              start < shift.start ||
              start + 30 > shift.end ||
              [...shift.breaks, ...blocks].some(intersects);
            const reason =
              blocks.find(intersects)?.reason ??
              (!shift || start < shift.start || start + 30 > shift.end
                ? "Outside working hours"
                : blocked
                  ? "Scheduled break"
                  : undefined);
            return (
              <div
                key={start}
                className={cn("plan-slot", start % 60 === 0 && "whole-hour")}
                title={reason ? tr(reason) : undefined}
              >
                <DropCell
                  slot={{ instructorId: i.id, start, date: d }}
                  ariaLabel={
                    reason
                      ? clock(start) + " · " + tr(reason)
                      : tr("New reservation at {time} on {date}", {
                          time: clock(start),
                          date: dateLabels.get(d) ?? d,
                        })
                  }
                  blocked={blocked}
                  covered={covered}
                  onNew={() =>
                    onNew({
                      date: d,
                      start,
                      instructorId: i.id,
                      locationId: location || i.locations[0],
                    })
                  }
                />
              </div>
            );
          })}
        </div>
        {lessons.map((entry) => (
          <Lesson
            key={entry.id}
            entry={entry}
            min={min}
            max={max}
            onOpen={() =>
              entry.courseId
                ? onCourse(entry.courseId)
                : onOpen(entry.reservationId ?? entry.id)
            }
            onResize={(duration) =>
              change(
                entry.id,
                { instructorId: i.id, start: entry.start, date: d },
                duration,
              )
            }
          />
        ))}
      </PlanTrack>
    );
  }
  return (
    <>
      <header className="page-heading planner-heading">
        <div>
          <h1>{tr("Planning")}</h1>
          <p>{tr("Manage the instructor calendar and assign reservations.")}</p>
        </div>
        <div className="heading-actions">
          <Button asChild variant="outline">
            <a href={"/planning-display?date=" + day}>
              <Monitor size={16} /> {tr("Display")}
            </a>
          </Button>
          <Button variant="outline" onClick={() => setCheckingIn(true)}>
            <ScanLine size={16} /> {tr("Check in")}
          </Button>
          <Button onClick={() => onNew({ date: day })}>
            <Plus size={17} /> {tr("New booking")}
          </Button>
        </div>
      </header>
      {checkingIn && (
        <TicketCheckIn
          day={day}
          mutate={mutate}
          onOpen={onOpen}
          onClose={() => setCheckingIn(false)}
        />
      )}
      <div className="panel planning-controls">
        <div
          className="planner-controls"
          role="group"
          aria-label={tr("Planning")}
        >
          <div className="planner-navigation">
            <div className="planner-date">
              <div className="date-controls">
                <Button
                  size="icon"
                  variant="outline"
                  aria-label={tr("Previous date")}
                  disabled={day <= range.min}
                  title={
                    day <= range.min
                      ? tr("Earliest date available in planning")
                      : undefined
                  }
                  onClick={() =>
                    setDay(
                      clampDate(
                        shiftDate(day, mode === "Day" ? -1 : -7),
                        range,
                      ),
                    )
                  }
                >
                  <ChevronLeft size={17} aria-hidden />
                </Button>
                <label className="date-picker">
                  <CalendarDays size={17} aria-hidden />
                  <time dateTime={day} aria-hidden>
                    {formatDay(
                      day,
                      {
                        weekday: "short",
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      },
                      uiLocale,
                    )}
                  </time>
                  <input
                    type="date"
                    aria-label={tr("Planner date")}
                    value={day}
                    min={range.min}
                    max={range.max}
                    onChange={(e) => {
                      if (e.target.value)
                        setDay(clampDate(e.target.value, range));
                    }}
                  />
                </label>
                <Button
                  size="icon"
                  variant="outline"
                  aria-label={tr("Next date")}
                  disabled={day >= range.max}
                  onClick={() =>
                    setDay(
                      clampDate(shiftDate(day, mode === "Day" ? 1 : 7), range),
                    )
                  }
                >
                  <ChevronRight size={17} aria-hidden />
                </Button>
              </div>
              {day !== today && (
                <Button
                  variant="ghost"
                  size="small"
                  onClick={() => setDay(today)}
                >
                  {tr("Today")}
                </Button>
              )}
            </div>
            <div
              className="segmented planner-view"
              role="group"
              aria-label={tr("Calendar view")}
            >
              {(["Day", "Week"] as const).map((x) => (
                <button
                  key={x}
                  type="button"
                  className={mode === x ? "selected" : ""}
                  aria-pressed={mode === x}
                  onClick={() => {
                    if (mode === x) return;
                    if (scrollPane.current) scrollPane.current.scrollLeft = 0;
                    setMode(x);
                  }}
                >
                  {tr(x)}
                </button>
              ))}
            </div>
          </div>
          <div className="planner-tools">
            <Searchbox
              value={search}
              onChange={setSearch}
              placeholder="Search instructors…"
            />
            <Button
              className="planner-tool"
              variant="outline"
              aria-expanded={filters}
              aria-controls={filters ? filtersId : undefined}
              title={tr("Filters")}
              onClick={() => setFilters(!filters)}
            >
              <SlidersHorizontal size={16} aria-hidden />
              <span className="planner-tool-label">{tr("Filters")}</span>
              {!!activeFilters && (
                <span className="planner-control-count">{activeFilters}</span>
              )}
            </Button>
            <Button
              className="planner-tool planner-queue-toggle"
              variant="outline"
              aria-expanded={queue}
              aria-controls={queue ? queueId : undefined}
              title={tr("Queue")}
              onClick={() => setQueue(!queue)}
            >
              {queue ? (
                <PanelRightClose size={16} aria-hidden />
              ) : (
                <PanelRightOpen size={16} aria-hidden />
              )}
              <span className="planner-tool-label">{tr("Queue")}</span>
              {pending.length > 0 && (
                <span className="planner-control-count">{pending.length}</span>
              )}
            </Button>
          </div>
        </div>
        {filters && (
          <div className="filter-grid" id={filtersId}>
            <select
              aria-label={tr("Discipline")}
              value={discipline}
              onChange={(e) => setDiscipline(e.target.value)}
            >
              <option value="">{tr("All disciplines")}</option>
              {disciplines.map((sport) => (
                <option key={sport} value={sport}>
                  {tr(sport)}
                </option>
              ))}
            </select>
            <select
              aria-label={tr("Language")}
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
            >
              <option value="">{tr("All languages")}</option>
              {languages.map((l) => (
                <option key={l} value={l}>
                  {tr(languageNames[l])}
                </option>
              ))}
            </select>
            <select
              aria-label={tr("Qualification")}
              value={qualification}
              onChange={(e) => setQualification(e.target.value)}
            >
              <option value="">{tr("All qualifications")}</option>
              {qualifications.map((q) => (
                <option key={q} value={q}>
                  {tr(q)}
                </option>
              ))}
            </select>
            <select
              aria-label={tr("Location")}
              value={location}
              onChange={(e) => setLocation(e.target.value)}
            >
              <option value="">{tr("All locations")}</option>
              {school.settings.locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      <div className={cn("planner-layout", queue && "with-queue")}>
        <DndContext
          sensors={sensors}
          collisionDetection={(args) => {
            const hits = pointerWithin(args);
            return hits.length ? hits : rectIntersection(args);
          }}
          onDragEnd={drop}
        >
          <section className="panel planner-board">
            <PlannerTimeline
              viewport={scrollPane}
              viewportId={viewportId}
              days={days}
              start={min}
              end={max}
              open={school.settings.open}
              close={school.settings.close}
              detailed={detailed}
              onScale={setDetailed}
            />
            <div
              ref={scrollPane}
              id={viewportId}
              className="planner-scroll"
              role="region"
              aria-label={tr("Instructor timetable")}
              tabIndex={0}
              onKeyDown={(event) => {
                if (event.target !== event.currentTarget) return;
                const pane = event.currentTarget;
                switch (event.key) {
                  case "Home":
                    pane.scrollLeft = 0;
                    break;
                  case "End":
                    pane.scrollLeft = pane.scrollWidth;
                    break;
                  case "ArrowLeft":
                    pane.scrollLeft -= 120;
                    break;
                  case "ArrowRight":
                    pane.scrollLeft += 120;
                    break;
                  default:
                    return;
                }
                event.preventDefault();
              }}
            >
              <div
                className={cn("planner-grid", mode === "Week" && "week")}
                style={
                  {
                    "--plan-days": days.length,
                    "--plan-day-min":
                      slots.length *
                        (mode === "Week" ? 26 : detailed ? 48 : 25) +
                      "px",
                  } as CSSProperties
                }
              >
                <div className="plan-head instructor-sticky">
                  <strong>{tr("Instructor")}</strong>
                  <small>
                    {instructors.length} {tr("resources")}
                  </small>
                </div>
                {days.map((d) => (
                  <div className="plan-head day-head" key={d}>
                    {mode === "Week" && (
                      <strong>
                        {formatDay(
                          d,
                          {
                            weekday: "short",
                            day: "numeric",
                            month: "short",
                          },
                          uiLocale,
                        )}
                      </strong>
                    )}
                    <div
                      className="plan-times"
                      style={{
                        gridTemplateColumns: `repeat(${slots.length},1fr)`,
                      }}
                    >
                      {slots.map((t) => (
                        <span key={t}>
                          {t % 60 === 0 && (mode === "Day" || t % 120 === 0)
                            ? clock(t)
                            : ""}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
                {instructors.map((i) => (
                  <div className="plan-row" key={i.id}>
                    <div className="instructor-sticky plan-instructor">
                      <Avatar name={i.name} color={i.color} size="small" />
                      <div>
                        <strong>{i.name}</strong>
                        {mode === "Day" ? (
                          <small className="plan-shift">
                            {(() => {
                              const shift = i.shifts.find(
                                (item) => item.weekday === weekday(day),
                              );
                              return shift
                                ? clock(shift.start) + "–" + clock(shift.end)
                                : tr("Off duty");
                            })()}
                          </small>
                        ) : (
                          <small>
                            {i.disciplines.map((item) => tr(item)).join(" / ")}{" "}
                            ·{" "}
                            {i.languages.map((l) => l.toUpperCase()).join(" ")}
                          </small>
                        )}
                      </div>
                    </div>
                    {days.map((d) => track(i, d))}
                  </div>
                ))}
              </div>
              {!instructors.length && (
                <Empty title={tr("No matching instructors")} />
              )}
            </div>
            <div className="planner-legend">
              <span>
                <i className="private" aria-hidden /> {tr("Private")}
              </span>
              <span>
                <i className="group" aria-hidden /> {tr("Group")}
              </span>
              <span>
                <i className="pending" aria-hidden /> {tr("Pending")}
              </span>
              <span>
                <i className="blocked" aria-hidden /> {tr("Unavailable")}
              </span>
            </div>
          </section>
          {queue && (
            <section className="panel queue" id={queueId}>
              <header>
                <h2>
                  {tr("Unassigned")} <span>{pending.length}</span>
                </h2>
                <p>{tr("Reservations awaiting an instructor")}</p>
                <Button
                  variant="outline"
                  size="small"
                  disabled={busy || !pending.length}
                  onClick={() =>
                    void run({ type: "bulk", ids: pending.map((r) => r.id) })
                  }
                >
                  <Sparkles size={15} /> {tr("Auto-assign queue")}
                </Button>
              </header>
              <div className="queue-list">
                {!pending.length ? (
                  <Empty title={tr("Queue is clear")} />
                ) : (
                  pending.map((r) => (
                    <QueueCard
                      key={r.id}
                      school={school}
                      r={r}
                      onOpen={() => onOpen(r.id)}
                    />
                  ))
                )}
              </div>
            </section>
          )}
        </DndContext>
      </div>
    </>
  );
}
function QueueCard({
  school,
  r,
  onOpen,
}: {
  school: Snapshot;
  r: Reservation;
  onOpen: () => void;
}) {
  const { tr, language: uiLocale } = useUi();
  const { attributes, listeners, setNodeRef, transform } = useDraggable({
    id: r.id,
  });
  return (
    <div
      ref={setNodeRef}
      className={cn("queue-card", transform && "dragging")}
      style={{
        transform: transform
          ? `translate3d(${transform.x}px,${transform.y}px,0)`
          : undefined,
      }}
    >
      <button className="queue-main" onClick={onOpen}>
        <strong>
          {school.customers.find((c) => c.id === r.customerId)?.name ?? r.id}
        </strong>
        <small>{tr(lessonName(school, r))}</small>
        <span>
          {formatDay(r.date, undefined, uiLocale)} · {clock(r.start)} ·{" "}
          {r.duration} {tr("min")}
        </span>
        {!recommendations(school, r).length && (
          <span className="queue-conflict">
            {tr("No eligible instructor at this time")}
          </span>
        )}
      </button>
      <button
        className="queue-grip"
        aria-label={tr("Move {name}", { name: r.id })}
        {...attributes}
        {...listeners}
      >
        <GripVertical size={16} />
      </button>
    </div>
  );
}

function TicketCheckIn({
  day,
  mutate,
  onOpen,
  onClose,
}: {
  day: string;
  mutate: Mutate;
  onOpen: (id: string) => void;
  onClose: () => void;
}) {
  const { tr, language } = useUi();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ id?: string; message: string } | null>(
    null,
  );
  const field = useRef<HTMLInputElement>(null);
  return (
    <Dialog
      title={tr("Ticket check-in")}
      subtitle={formatDay(day, undefined, language)}
      onClose={onClose}
    >
      <form
        className="dialog-form"
        onSubmit={async (event) => {
          event.preventDefault();
          setError("");
          setResult(null);
          setBusy(true);
          try {
            const { id, message } = await mutate({
              type: "check-in",
              code,
              date: day,
            });
            setResult({ id, message });
            setCode("");
          } catch (error) {
            setError(errorMessage(error));
          } finally {
            setBusy(false);
            field.current?.focus();
          }
        }}
      >
        <Field label={tr("Scan a voucher or enter its booking ID")}>
          <input
            ref={field}
            required
            autoFocus
            autoComplete="off"
            placeholder="SO-1042"
            pattern="([Ss][Oo]|[Pp][Ss])-[0-9]{1,10}"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </Field>
        <ErrorText error={error} />
        {result && (
          <div role="status" className="notice">
            {tr(result.message)} ·{" "}
            <button
              type="button"
              className="text-link"
              onClick={() => {
                onClose();
                if (result.id) onOpen(result.id);
              }}
            >
              {result.id}
            </button>
          </div>
        )}
        <footer className="dialog-actions">
          <Button type="submit" disabled={busy}>
            {tr("Check in")}
          </Button>
        </footer>
      </form>
    </Dialog>
  );
}
