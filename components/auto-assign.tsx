"use client";
import { useMemo, useState } from "react";
import { useUi } from "@/components/app-language";
import {
  ArrowRight,
  CalendarClock,
  Check,
  Repeat2,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import {
  planAssignments,
  type PlanChoice,
  type PlannedLesson,
  type UnplacedLesson,
} from "@/lib/auto-assign";
import { errorMessage, type Mutate } from "@/lib/client";
import {
  clock,
  formatDay,
  lessonName,
  type Assignment,
  type Snapshot,
} from "@/lib/model";
import { romeMinutes } from "./display-board";
import { Avatar, Button, Dialog, Empty, ErrorText, cn } from "./ui";

const obstacleLabels = {
  busy: "{count} already teaching",
  hours: "{count} off shift or on a break",
  absent: "{count} away",
  qualification: "{count} without the qualification",
  language: "{count} without the language",
  lessonType: "{count} skip this lesson type",
  location: "{count} in other areas",
  discipline: "{count} teach another sport",
  inactive: "{count} inactive",
} as const;

const shortReasons: Record<string, string> = {
  "Preferred for this lesson": "Preferred here",
  "Speaks every participant’s preferred language": "Right language",
  "Works with this age group": "Age group",
  "Teaches this skill level": "Level",
  "Has taught this customer before": "Knows this guest",
  "Same instructor for this guest’s lessons": "Same for all their lessons",
  "Fits next to an existing lesson": "No gap in the day",
  "Requested instructor": "Requested by guest",
};

/** Shows what auto-assign would do, so staff can adjust it before saving. */
export function AutoAssign({
  school,
  mutate,
  ids,
  onClose,
}: {
  school: Snapshot;
  mutate: Mutate;
  ids?: string[];
  onClose: () => void;
}) {
  const { tr, language } = useUi();
  const today = school.settings.demoDate;
  // Fixed while the dialog is open, so the plan does not shift under the user.
  const [now] = useState(romeMinutes);
  const [wanted] = useState(ids);
  const [choices, setChoices] = useState<Record<string, PlanChoice>>({});
  const [skipped, setSkipped] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const plan = useMemo(
    () => planAssignments(school, { today, now, ids: wanted, choices }),
    [school, today, now, wanted, choices],
  );
  const chosen = plan.lessons.filter((l) => !skipped.includes(l.id));
  const total = plan.lessons.length + plan.unplaced.length;
  const days = [...new Set(plan.lessons.map((l) => l.date))];
  const teacher = (id: string | null) =>
    school.instructors.find((i) => i.id === id);
  const reservation = (id: string) =>
    school.reservations.find((r) => r.id === id);
  const guest = (id: string) =>
    school.customers.find((c) => c.id === reservation(id)?.customerId)?.name ??
    id;
  function describe(l: PlannedLesson | UnplacedLesson) {
    const course = school.courses.find((c) => c.id === l.id);
    const r = reservation(l.id);
    return {
      name: course ? tr(course.name) : guest(l.id),
      lesson: course ? tr("Group course") : r ? tr(lessonName(school, r)) : "",
    };
  }
  const choose = (id: string, change: PlanChoice) =>
    setChoices((all) => ({ ...all, [id]: { ...all[id], ...change } }));
  const undo = (id: string) =>
    setChoices((all) =>
      Object.fromEntries(Object.entries(all).filter(([key]) => key !== id)),
    );
  const when = (date: string, start: number) =>
    formatDay(date, undefined, language) + " · " + clock(start);

  async function save() {
    setBusy(true);
    setError("");
    const items = chosen.flatMap((l): Assignment[] => [
      ...(l.move
        ? [
            {
              id: l.move.id,
              kind: "private" as const,
              from: l.move.from,
              instructorId: l.move.to,
            },
          ]
        : []),
      {
        id: l.id,
        kind: l.kind,
        from: l.from,
        instructorId: l.instructorId,
        ...(choices[l.id]?.start !== undefined
          ? { date: l.date, start: l.start }
          : {}),
      },
    ]);
    try {
      await mutate({ type: "assign", items });
      onClose();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <Dialog
      wide
      title={tr("Auto-assign")}
      subtitle={tr("Review the plan. Nothing changes until you assign it.")}
      onClose={onClose}
    >
      <div className="assign-plan">
        {!total ? (
          <Empty title={tr("Queue is clear")} />
        ) : (
          <p className="assign-summary" role="status">
            <Sparkles size={17} aria-hidden />
            <strong>
              {tr("{count} of {total} lessons can be assigned", {
                count: plan.lessons.length,
                total,
              })}
            </strong>
          </p>
        )}
        {plan.unplaced.length > 0 && (
          <section>
            <h3>{tr("Needs your decision")}</h3>
            {plan.unplaced.map((l) => {
              const { name, lesson } = describe(l);
              return (
                <article className="assign-row unplaced" key={l.id}>
                  <TriangleAlert size={17} aria-hidden />
                  <div>
                    <strong>{name}</strong>
                    <small>
                      {when(l.date, l.start)} · {l.duration} {tr("min")} ·{" "}
                      {lesson}
                    </small>
                    <p>
                      {tr("Nobody is free:")}{" "}
                      {Object.entries(obstacleLabels)
                        .flatMap(([kind, label]) => {
                          const count =
                            l.obstacles[kind as keyof typeof obstacleLabels];
                          return count ? [tr(label, { count })] : [];
                        })
                        .join(", ")}
                    </p>
                    {choices[l.id] ? (
                      <Button
                        size="small"
                        variant="outline"
                        onClick={() => undo(l.id)}
                      >
                        {tr("Undo my choice")}
                      </Button>
                    ) : (
                      l.times.length > 0 && (
                        <div className="assign-times">
                          <span>{tr("Would fit at")}</span>
                          {l.times.map((time) => (
                            <Button
                              key={time.date + time.start}
                              size="small"
                              variant="outline"
                              aria-label={tr("Move {name} to {time}", {
                                name,
                                time: when(time.date, time.start),
                              })}
                              onClick={() => choose(l.id, time)}
                            >
                              {time.date === l.date
                                ? clock(time.start)
                                : when(time.date, time.start)}
                            </Button>
                          ))}
                        </div>
                      )
                    )}
                  </div>
                </article>
              );
            })}
          </section>
        )}
        {days.map((date) => (
          <section key={date}>
            <h3>{formatDay(date, undefined, language)}</h3>
            {plan.lessons
              .filter((l) => l.date === date)
              .map((l) => {
                const { name, lesson } = describe(l);
                const i = teacher(l.instructorId)!;
                const on = !skipped.includes(l.id);
                const r = reservation(l.id);
                const choice = choices[l.id];
                const names = l.options.includes(i.id)
                  ? l.options
                  : [i.id, ...l.options];
                return (
                  <article
                    className={cn("assign-row", !on && "skipped")}
                    key={l.id}
                  >
                    <input
                      type="checkbox"
                      checked={on}
                      aria-label={tr("Assign {name}", { name })}
                      onChange={() =>
                        setSkipped((all) =>
                          on ? [...all, l.id] : all.filter((id) => id !== l.id),
                        )
                      }
                    />
                    <div>
                      <strong>{name}</strong>
                      <small>
                        {clock(l.start)}–{clock(l.start + l.duration)} ·{" "}
                        {lesson}
                      </small>
                      {choice?.start !== undefined && r && (
                        <p className="assign-note change">
                          <CalendarClock size={14} aria-hidden />
                          {tr(
                            "Was {time}. Agree the new time with the guest.",
                            {
                              time: when(r.date, r.start),
                            },
                          )}
                        </p>
                      )}
                      {l.from && l.from !== l.instructorId && (
                        <p className="assign-note change">
                          <Repeat2 size={14} aria-hidden />
                          {tr("{name} can no longer teach this lesson", {
                            name: teacher(l.from)?.name ?? "",
                          })}
                        </p>
                      )}
                      {l.move && (
                        <p className="assign-note change">
                          <Repeat2 size={14} aria-hidden />
                          {tr(
                            "Also moves {guest} at {time} from {from} to {to}",
                            {
                              guest: guest(l.move.id),
                              time: clock(l.move.start),
                              from: teacher(l.move.from)?.name ?? "",
                              to: teacher(l.move.to)?.name ?? "",
                            },
                          )}
                        </p>
                      )}
                      {l.warnings.map((warning, n) => (
                        <p className="assign-note warning" key={n}>
                          <TriangleAlert size={14} aria-hidden />
                          {tr(warning.text, warning.values)}
                        </p>
                      ))}
                      {choice && (
                        <button
                          type="button"
                          className="text-link"
                          onClick={() => undo(l.id)}
                        >
                          {tr("Undo my choice")}
                        </button>
                      )}
                    </div>
                    <ArrowRight
                      className="assign-arrow"
                      size={16}
                      aria-hidden
                    />
                    <div className="assign-teacher">
                      <Avatar name={i.name} color={i.color} />
                      <div>
                        <select
                          aria-label={tr("Instructor for {name}", { name })}
                          value={i.id}
                          disabled={!on}
                          onChange={(e) =>
                            choose(l.id, { instructorId: e.target.value })
                          }
                        >
                          {names.map((id) => (
                            <option key={id} value={id}>
                              {teacher(id)?.name}
                            </option>
                          ))}
                        </select>
                        <small>
                          {l.reasons
                            .map((reason) => tr(shortReasons[reason] ?? reason))
                            .join(" · ") || tr("Meets all requirements")}
                        </small>
                      </div>
                    </div>
                  </article>
                );
              })}
          </section>
        ))}
      </div>
      <footer className="assign-footer">
        <ErrorText error={error} />
        <span>{tr("Guests with a private lesson get an update.")}</span>
        <Button variant="outline" onClick={onClose}>
          {tr("Cancel")}
        </Button>
        <Button disabled={busy || !chosen.length} onClick={() => void save()}>
          <Check size={16} />{" "}
          {tr("Assign lessons ({count})", { count: chosen.length })}
        </Button>
      </footer>
    </Dialog>
  );
}
