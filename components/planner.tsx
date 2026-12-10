"use client";
import { useUi } from "@/components/app-language";
import {
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  useEffect,
} from "react";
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
  Ban,
} from "lucide-react";
import {
  active,
  disciplines,
  clock,
  formatDay,
  lessonName,
  qualifications,
  privateSessions,
  planningRange,
  clampDate,
  shiftDate,
  weekday,
  type Instructor,
  type Block,
  type Snapshot,
  type Reservation,
  spokenLanguages,
  spokenLanguageNames,
} from "@/lib/model";
import { isAwaitingCheckout } from "@/lib/office-model";
import {
  DEFAULT_TRAVEL_MINUTES,
  recommendations,
  schedulingWarning,
  travelWarnings,
} from "@/lib/rules";
import { instructorRanking } from "@/lib/ranking";
import {
  BlockTimeDialog,
  EditBlockDialog,
  SelectionDialog,
  type BlockDraft,
} from "./block-dialogs";
import { CourseBoard } from "./course-board";
import { LanguageFlag, LanguageFlags, SymbolMarks } from "./instructor-marks";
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
import { assignmentQueue } from "@/lib/auto-assign";
import { AutoAssign } from "./auto-assign";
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
  locationId?: string;
  place?: number;
  block?: Block;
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
  selected,
  onSelectStart,
  onSelectMove,
  onMenu,
}: {
  slot: Slot;
  onNew: () => void;
  blocked: boolean;
  covered: boolean;
  ariaLabel: string;
  selected: boolean;
  onSelectStart: () => void;
  onSelectMove: () => void;
  onMenu: () => void;
}) {
  return (
    <button
      type="button"
      data-instructor={slot.instructorId}
      data-start={slot.start}
      className={cn("plan-cell", blocked && "blocked", selected && "selected")}
      onPointerDown={(e) => {
        if (e.button !== 0 || e.pointerType === "touch") return;
        e.preventDefault();
        onSelectStart();
      }}
      onPointerEnter={onSelectMove}
      onContextMenu={(e) => {
        e.preventDefault();
        onMenu();
      }}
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
  onDelete,
}: {
  entry: Entry;
  min: number;
  max: number;
  onOpen: () => void;
  onResize: (duration: number) => Promise<void>;
  onDelete?: () => void;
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
      onKeyDown={(e) => {
        if (onDelete && (e.key === "Delete" || e.key === "Backspace")) {
          e.preventDefault();
          onDelete();
        }
      }}
    >
      <button className="lesson-main" onClick={onOpen}>
        <strong>
          {entry.warning && <TriangleAlert size={11} />}
          {entry.delivered && (
            <Check size={13} aria-label={tr("Completed")} />
          )}{" "}
          {entry.place !== undefined && (
            <i className={"place-dot place-" + (entry.place % 6)} aria-hidden />
          )}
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
  const [spoken, setSpoken] = useState<string[]>([]);
  const [marked, setMarked] = useState("");
  const [board, setBoard] = useState<"Instructors" | "Courses">("Instructors");
  const [byTurn, setByTurn] = useState(false);
  const [blocking, setBlocking] = useState<BlockDraft | null>(null);
  const [editing, setEditing] = useState<{
    instructorId: string;
    block: Block;
  } | null>(null);
  const [selection, setSelection] = useState<{
    instructorId: string;
    date: string;
    anchor: number;
    end: number;
  } | null>(null);
  const [menu, setMenu] = useState<{
    instructorId: string;
    date: string;
    start: number;
    end: number;
  } | null>(null);
  const dragged = useRef(false);
  const dateInput = useRef<HTMLInputElement>(null);
  const [qualification, setQualification] = useState("");
  const [location, setLocation] = useState("");
  const [busy, setBusy] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const waiting = useMemo(
    () => assignmentQueue(school, today),
    [school, today],
  );
  const displaced = waiting.reservations.filter((r) => r.instructorId).length;
  const scrollPane = useRef<HTMLDivElement>(null);
  const viewportId = useId();
  const filtersId = useId();
  const queueId = useId();
  const activeFilters = [
    discipline,
    spoken.length,
    qualification,
    location,
    marked,
  ].filter(Boolean).length;
  const customers = useMemo(
    () => new Map(school.customers.map((c) => [c.id, c.name])),
    [school.customers],
  );
  const standing = useMemo(
    () => instructorRanking(school, today),
    [school, today],
  );
  const matching = school.instructors.filter(
    (i) =>
      i.active &&
      i.name.toLowerCase().includes(search.toLowerCase()) &&
      (!discipline || i.disciplines.some((d) => d === discipline)) &&
      (!spoken.length || i.languages.some((l) => spoken.includes(l))) &&
      (!qualification || i.qualifications.includes(qualification)) &&
      (!location || i.locations.includes(location)) &&
      (!marked || !!i.symbols?.includes(marked)),
  );
  const instructors = matching.toSorted((a, b) =>
    byTurn
      ? (standing.get(a.id)?.position ?? 0) -
        (standing.get(b.id)?.position ?? 0)
      : a.name.localeCompare(b.name),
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
    const places = new Map(school.settings.locations.map((l, n) => [l.id, n]));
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
              label: (r.requested ? "★ " : "") + customer,
              subtitle: r.discipline,
              start: slot.start,
              duration: slot.duration,
              reservationId: r.id,
              locationId: r.locationId,
              place: places.get(r.locationId),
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
          locationId: c.locationId,
          place: places.get(c.locationId),
          warning,
        });
    }
    const needed = school.settings.travelMinutes ?? DEFAULT_TRAVEL_MINUTES;
    const areas = new Map(school.settings.locations.map((l) => [l.id, l.name]));
    for (const list of result.values()) {
      const travel = travelWarnings(
        list.map((e) => ({ ...e, locationId: e.locationId ?? "" })),
        needed,
      );
      for (const entry of list) {
        const issue = travel.get(entry.id);
        if (issue)
          entry.warning ??= tr(
            "Only {minutes} min to get from {from} to {to}",
            {
              minutes: issue.gap,
              from: areas.get(issue.from) ?? "",
              to: areas.get(issue.to) ?? "",
            },
          );
      }
    }
    return result;
  }, [school, customers, visibleDays, tr]);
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
  function moveBlock(
    instructorId: string,
    block: Block,
    to: { instructorId: string; date: string; start: number; end: number },
  ) {
    return run({
      type: "move-block",
      instructorId,
      id: block.id,
      toInstructorId: to.instructorId,
      date: to.date,
      start: to.start,
      end: to.end,
    });
  }
  function removeBlock(instructorId: string, block: Block) {
    if (window.confirm(tr("Delete this block?")))
      void run({ type: "remove-blocks", instructorId, ids: [block.id] });
  }
  // A drag across cells selects a period; a plain click still books.
  const selecting = useRef(selection);
  useEffect(() => {
    selecting.current = selection;
  }, [selection]);
  useEffect(() => {
    function release() {
      const current = selecting.current;
      if (!current) return;
      selecting.current = null;
      setSelection(null);
      if (current.end === current.anchor) return;
      dragged.current = true;
      setTimeout(() => (dragged.current = false), 0);
      setMenu({
        instructorId: current.instructorId,
        date: current.date,
        start: Math.min(current.anchor, current.end),
        end: Math.max(current.anchor, current.end) + 30,
      });
    }
    window.addEventListener("pointerup", release);
    return () => window.removeEventListener("pointerup", release);
  }, []);
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      const target = e.target as HTMLElement;
      if (
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        /INPUT|TEXTAREA|SELECT/.test(target.tagName) ||
        document.querySelector("[role=dialog]")
      )
        return;
      if (e.key === "F6" || e.key.toLowerCase() === "c") {
        e.preventDefault();
        setBoard((b) => (b === "Courses" ? "Instructors" : "Courses"));
      } else if (e.key.toLowerCase() === "d") {
        e.preventDefault();
        dateInput.current?.focus();
        dateInput.current?.showPicker?.();
      } else if (e.key.toLowerCase() === "t") {
        e.preventDefault();
        setDay(today);
      }
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [today]);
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
    const id = String(event.active.id);
    if (id.startsWith("block:")) {
      const [, owner, blockId] = id.split(":");
      const block = school.instructors
        .find((i) => i.id === owner)
        ?.blocks.find((b) => b.id === blockId);
      if (block)
        void moveBlock(owner, block, {
          ...target,
          start,
          end: Math.min(max, start + block.end - block.start),
        });
      return;
    }
    void change(id, { ...target, start });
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
        {mode === "Week" && [0, 6].includes(weekday(d)) && (
          <i className="plan-weekend" aria-hidden />
        )}
        {mode === "Week" && d === today && (
          <i className="plan-today" aria-hidden />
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
                  selected={
                    selection?.instructorId === i.id &&
                    selection.date === d &&
                    start >= Math.min(selection.anchor, selection.end) &&
                    start <= Math.max(selection.anchor, selection.end)
                  }
                  onSelectStart={() =>
                    setSelection({
                      instructorId: i.id,
                      date: d,
                      anchor: start,
                      end: start,
                    })
                  }
                  onSelectMove={() =>
                    setSelection((current) =>
                      current &&
                      current.instructorId === i.id &&
                      current.date === d
                        ? { ...current, end: start }
                        : current,
                    )
                  }
                  onMenu={() =>
                    setMenu({
                      instructorId: i.id,
                      date: d,
                      start,
                      end: start + 30,
                    })
                  }
                  onNew={() =>
                    !dragged.current &&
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
        {blocks.map((block) => {
          const kind = block.kind ?? "Unavailable";
          return (
            <Lesson
              key={"block-" + block.id}
              entry={{
                id: "block:" + i.id + ":" + block.id,
                label: tr(kind),
                subtitle: block.reason === kind ? "" : block.reason,
                start: block.start,
                duration: block.end - block.start,
                kind: "block " + kind.toLowerCase().replace(" ", "-"),
                draggable: true,
                block,
              }}
              min={min}
              max={max}
              onOpen={() => setEditing({ instructorId: i.id, block })}
              onDelete={() => removeBlock(i.id, block)}
              onResize={(duration) =>
                moveBlock(i.id, block, {
                  instructorId: i.id,
                  date: d,
                  start: block.start,
                  end: Math.min(max, block.start + duration),
                })
              }
            />
          );
        })}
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
          <Button variant="outline" onClick={() => setBlocking({ from: day })}>
            <Ban size={16} aria-hidden /> {tr("Block time")}
          </Button>
          <Button variant="outline" onClick={() => setCheckingIn(true)}>
            <ScanLine size={16} /> {tr("Check in")}
          </Button>
          <Button onClick={() => onNew({ date: day })}>
            <Plus size={17} /> {tr("New booking")}
          </Button>
        </div>
      </header>
      {blocking && (
        <BlockTimeDialog
          school={school}
          mutate={mutate}
          draft={blocking}
          onClose={() => setBlocking(null)}
        />
      )}
      {editing && (
        <EditBlockDialog
          school={school}
          mutate={mutate}
          instructorId={editing.instructorId}
          block={editing.block}
          onClose={() => setEditing(null)}
        />
      )}
      {menu && (
        <SelectionDialog
          name={
            school.instructors.find((i) => i.id === menu.instructorId)?.name ??
            ""
          }
          date={menu.date}
          start={menu.start}
          end={menu.end}
          onClose={() => setMenu(null)}
          onBooking={() => {
            const person = school.instructors.find(
              (i) => i.id === menu.instructorId,
            );
            setMenu(null);
            onNew({
              date: menu.date,
              start: menu.start,
              duration: menu.end - menu.start,
              instructorId: menu.instructorId,
              locationId: location || person?.locations[0],
            });
          }}
          onBlock={(kind) => {
            setMenu(null);
            void run({
              type: "bulk-block",
              instructorId: menu.instructorId,
              kind,
              reason: "",
              from: menu.date,
              to: menu.date,
              weekdays: [weekday(menu.date)],
              start: menu.start,
              end: menu.end,
            });
          }}
        />
      )}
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
                    ref={dateInput}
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
            <div className="segmented" role="group" aria-label={tr("Board")}>
              {(["Instructors", "Courses"] as const).map((x) => (
                <button
                  key={x}
                  type="button"
                  className={board === x ? "selected" : ""}
                  aria-pressed={board === x}
                  title={tr("Switch board (C or F6)")}
                  onClick={() => setBoard(x)}
                >
                  {tr(x)}
                </button>
              ))}
            </div>
            {board === "Instructors" && (
              <div
                className="segmented"
                role="group"
                aria-label={tr("Instructor order")}
              >
                {[false, true].map((value) => (
                  <button
                    key={String(value)}
                    type="button"
                    className={byTurn === value ? "selected" : ""}
                    aria-pressed={byTurn === value}
                    onClick={() => setByTurn(value)}
                  >
                    {value ? tr("Turn order") : "A–Z"}
                  </button>
                ))}
              </div>
            )}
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
              placeholder={
                board === "Courses" ? "Search courses…" : "Search instructors…"
              }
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
            <div
              className="language-chips"
              role="group"
              aria-label={tr("Language")}
            >
              {spokenLanguages.map((l) => (
                <button
                  key={l}
                  type="button"
                  aria-pressed={spoken.includes(l)}
                  title={tr(spokenLanguageNames[l])}
                  aria-label={tr(spokenLanguageNames[l])}
                  onClick={() =>
                    setSpoken(
                      spoken.includes(l)
                        ? spoken.filter((x) => x !== l)
                        : [...spoken, l],
                    )
                  }
                >
                  <LanguageFlag language={l} /> {l.toUpperCase()}
                </button>
              ))}
            </div>
            {!!school.settings.symbols?.length && (
              <select
                aria-label={tr("Symbol")}
                value={marked}
                onChange={(e) => setMarked(e.target.value)}
              >
                <option value="">{tr("All symbols")}</option>
                {school.settings.symbols.map((symbol) => (
                  <option key={symbol.id} value={symbol.id}>
                    {symbol.name}
                  </option>
                ))}
              </select>
            )}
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
            {board === "Courses" ? (
              <CourseBoard
                school={school}
                days={days}
                min={min}
                max={max}
                search={search}
                location={location}
                discipline={discipline}
                onCourse={onCourse}
              />
            ) : (
              <>
                <PlannerTimeline
                  viewport={scrollPane}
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
                  aria-label={tr("Instructor calendar")}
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
                        {d === today &&
                          now !== null &&
                          now > min &&
                          now < max && (
                            <b
                              className="plan-now"
                              aria-hidden
                              style={
                                {
                                  "--now":
                                    (100 * (now - min)) / (max - min) + "%",
                                } as CSSProperties
                              }
                            >
                              {clock(now)}
                            </b>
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
                            <strong>
                              {i.name}
                              <SymbolMarks
                                symbols={school.settings.symbols}
                                assigned={i.symbols}
                              />
                            </strong>
                            {(byTurn ||
                              (i.membership && i.membership !== "Member")) && (
                              <small className="plan-standing">
                                {byTurn &&
                                  "#" +
                                    standing.get(i.id)?.position +
                                    " · " +
                                    tr("{points} pts", {
                                      points: standing.get(i.id)?.points ?? 0,
                                    })}
                                {i.membership && i.membership !== "Member" && (
                                  <em className={i.membership.toLowerCase()}>
                                    {tr(i.membership)}
                                  </em>
                                )}
                              </small>
                            )}
                            {mode === "Day" ? (
                              <small className="plan-shift">
                                <LanguageFlags languages={i.languages} />
                                {(() => {
                                  const shift = i.shifts.find(
                                    (item) => item.weekday === weekday(day),
                                  );
                                  return shift
                                    ? clock(shift.start) +
                                        "–" +
                                        clock(shift.end)
                                    : tr("Off duty");
                                })()}
                              </small>
                            ) : (
                              <small>
                                <LanguageFlags languages={i.languages} />{" "}
                                {i.disciplines
                                  .map((item) => tr(item))
                                  .join(" / ")}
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
                  {school.settings.locations.map((l, n) => (
                    <span key={l.id}>
                      <i className={"place-dot place-" + (n % 6)} aria-hidden />{" "}
                      {l.name}
                    </span>
                  ))}
                  <span className="planner-hint">
                    {tr(
                      "Drag across empty cells or right-click to block time. Keys: C boards, D date, T today.",
                    )}
                  </span>
                </div>
              </>
            )}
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
                  disabled={
                    busy ||
                    !(waiting.reservations.length + waiting.courses.length)
                  }
                  onClick={() => setAssigning(true)}
                >
                  <Sparkles size={15} /> {tr("Auto-assign")}
                </Button>
                {displaced > 0 && (
                  <p className="queue-also">
                    {tr("Lessons that need another instructor: {count}", {
                      count: displaced,
                    })}
                  </p>
                )}
                {waiting.courses.length > 0 && (
                  <p className="queue-also">
                    {tr("Courses without an instructor: {count}", {
                      count: waiting.courses.length,
                    })}
                  </p>
                )}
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
      {assigning && (
        <AutoAssign
          school={school}
          mutate={mutate}
          onClose={() => setAssigning(false)}
        />
      )}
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
