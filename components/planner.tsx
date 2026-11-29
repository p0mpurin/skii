"use client";
import { useUi } from "@/components/app-language";
import { useMemo, useRef, useState } from "react";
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
  ChevronLeft,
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
  shiftDate,
  weekday,
  type Instructor,
  type Snapshot,
  type Reservation,
} from "@/lib/model";
import { schedulingWarning } from "@/lib/rules";
import { errorMessage, type Mutate } from "@/lib/client";
import { Avatar, Button, Empty, Searchbox, cn } from "./ui";
import type { Draft } from "./booking";
type Slot = { instructorId: string; start: number; date: string };
type Entry = {
  id: string;
  label: string;
  subtitle: string;
  start: number;
  duration: number;
  kind: string;
  draggable: boolean;
  warning?: string | null;
  courseId?: string;
};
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
  const { setNodeRef, isOver } = useDroppable({
    id: `${slot.instructorId}|${slot.date}|${slot.start}`,
    data: slot,
  });
  return (
    <button
      ref={setNodeRef}
      type="button"
      data-instructor={slot.instructorId}
      data-start={slot.start}
      className={cn("plan-cell", isOver && "over", blocked && "blocked")}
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
    useDraggable({ id: entry.id, disabled: !entry.draggable });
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
          {entry.warning && <TriangleAlert size={11} />} {entry.label}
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
  const [day, setDay] = useState(school.settings.demoDate);
  const [mode, setMode] = useState<"Day" | "Week">("Day");
  const [queue, setQueue] = useState(true);
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState(false);
  const [discipline, setDiscipline] = useState("");
  const [language, setLanguage] = useState("");
  const [qualification, setQualification] = useState("");
  const [location, setLocation] = useState("");
  const [busy, setBusy] = useState(false);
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
        r.date >= school.settings.demoDate,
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
  const entries = useMemo(() => {
    const result = new Map<string, Entry[]>();
    function add(key: string, e: Entry) {
      result.set(key, [...(result.get(key) ?? []), e]);
    }
    for (const r of school.reservations)
      if (r.instructorId && active(r) && !r.courseId) {
        const customer =
          school.customers.find((c) => c.id === r.customerId)?.name ?? r.id;
        add(r.instructorId + "|" + r.date, {
          id: r.id,
          label: customer,
          subtitle: r.discipline,
          start: r.start,
          duration: r.duration,
          kind:
            r.status === "Pending"
              ? "pending"
              : r.discipline === "Snowboard"
                ? "snowboard"
                : "private",
          draggable: r.status !== "Completed",
          warning: schedulingWarning(school, r),
        });
      }
    for (const c of school.courses)
      if (c.instructorId && c.published)
        for (const slot of c.sessions)
          add(c.instructorId + "|" + slot.date, {
            id: slot.id,
            label: c.name,
            subtitle: "Group",
            start: slot.start,
            duration: slot.duration,
            kind: "group",
            draggable: false,
            courseId: c.id,
            warning: school.reservations
              .filter((r) => r.courseId === c.id)
              .map((r) => schedulingWarning(school, r))
              .find(Boolean),
          });
    return result;
  }, [school]);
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
  function drop(event: DragEndEvent) {
    const slot = event.over?.data.current as Slot | undefined;
    if (slot && !busy) void change(String(event.active.id), slot);
  }
  const min = Math.floor(school.settings.open / 30) * 30;
  const max = Math.ceil(school.settings.close / 30) * 30;
  const slots = Array.from(
    { length: (max - min) / 30 },
    (_, i) => min + i * 30,
  );
  function track(i: Instructor, d: string) {
    const lessons = entries.get(i.id + "|" + d) ?? [];
    const shift = i.shifts.find((sh) => sh.weekday === weekday(d));
    const blocks = i.blocks.filter((b) => b.date === d);
    return (
      <div key={d} className="plan-track">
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
            const reason = blocks.find(intersects)?.reason;
            return (
              <div
                key={start}
                className={cn("plan-slot", start % 60 === 0 && "whole-hour")}
                title={reason ? tr(reason) : undefined}
              >
                <DropCell
                  slot={{ instructorId: i.id, start, date: d }}
                  ariaLabel={tr("New reservation at {time} on {date}", {
                    time: clock(start),
                    date: dateLabels.get(d) ?? d,
                  })}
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
              entry.courseId ? onCourse(entry.courseId) : onOpen(entry.id)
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
      </div>
    );
  }
  return (
    <>
      <header className="page-heading">
        <div>
          <h1>{tr("Planning")}</h1>
          <p>{tr("Manage the instructor calendar and assign reservations.")}</p>
        </div>
        <div className="heading-actions">
          <Button onClick={() => onNew({ date: day })}>
            <Plus size={17} /> {tr("New booking")}
          </Button>
        </div>
      </header>
      <div className="panel planning-controls">
        <div className="planner-controls">
          <div className="date-controls">
            <Button
              size="icon"
              variant="outline"
              aria-label={tr("Previous date")}
              onClick={() => setDay(shiftDate(day, mode === "Day" ? -1 : -7))}
            >
              <ChevronLeft size={17} />
            </Button>
            <label className="date-picker">
              <CalendarDays size={15} />
              <span>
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
              </span>
              <input
                type="date"
                aria-label={tr("Planner date")}
                value={day}
                onChange={(e) => {
                  if (e.target.value) setDay(e.target.value);
                }}
              />
            </label>
            <Button
              size="icon"
              variant="outline"
              aria-label={tr("Next date")}
              onClick={() => setDay(shiftDate(day, mode === "Day" ? 1 : 7))}
            >
              <ChevronRight size={17} />
            </Button>
            <Button
              variant="ghost"
              size="small"
              onClick={() => setDay(school.settings.demoDate)}
            >
              {school.demo ? tr("Demo date") : tr("Today")}
            </Button>
          </div>
          <div className="heading-actions">
            <div className="segmented">
              {(["Day", "Week"] as const).map((x) => (
                <button
                  key={x}
                  className={mode === x ? "selected" : ""}
                  onClick={() => setMode(x)}
                >
                  {tr(x)}
                </button>
              ))}
            </div>
            <Button
              variant="outline"
              size="small"
              onClick={() => setQueue(!queue)}
            >
              {queue ? (
                <PanelRightClose size={16} />
              ) : (
                <PanelRightOpen size={16} />
              )}{" "}
              {tr("Queue")}
            </Button>
          </div>
        </div>
        <div className="planner-controls search-controls">
          <Searchbox
            value={search}
            onChange={setSearch}
            placeholder={tr("Search instructors…")}
          />
          <Button
            size="small"
            variant={filters ? "default" : "outline"}
            onClick={() => setFilters(!filters)}
          >
            <SlidersHorizontal size={15} /> {tr("Filters")}
            {[discipline, language, qualification, location].filter(Boolean)
              .length
              ? " (" +
                [discipline, language, qualification, location].filter(Boolean)
                  .length +
                ")"
              : ""}
          </Button>
          <div className="planner-legend">
            <span>
              <i className="private" /> {tr("Private")}
            </span>
            <span>
              <i className="group" /> {tr("Group")}
            </span>
            <span>
              <i className="pending" /> {tr("Pending")}
            </span>
            <span>
              <i className="blocked" /> {tr("Unavailable")}
            </span>
          </div>
        </div>
        {filters && (
          <div className="filter-grid">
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
          <section className="panel planner-scroll">
            <div
              className={cn("planner-grid", mode === "Week" && "week")}
              style={{
                gridTemplateColumns: `170px repeat(${days.length}, minmax(${mode === "Day" ? 640 : 350}px,1fr))`,
              }}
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
                      <small>
                        {i.disciplines.map((item) => tr(item)).join(" / ")} ·{" "}
                        {i.languages.map((l) => l.toUpperCase()).join(" ")}
                      </small>
                    </div>
                  </div>
                  {days.map((d) => track(i, d))}
                </div>
              ))}
            </div>
            {!instructors.length && (
              <Empty title={tr("No matching instructors")} />
            )}
          </section>
          {queue && (
            <section className="panel queue">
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
