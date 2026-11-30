"use client";

import { useState } from "react";
import { CalendarX2 } from "lucide-react";
import { affectedLessons, replacementOptions } from "@/lib/instructor-absences";
import { clock, formatDay, type Snapshot } from "@/lib/model";
import type { InstructorAbsenceReport } from "@/lib/office-model";
import { errorMessage, type Mutate } from "@/lib/client";
import { useUi } from "./app-language";
import { Button, ErrorText, Field } from "./ui";

export function OfficeAbsenceReports({
  school,
  mutate,
}: {
  school: Snapshot;
  mutate: Mutate;
}) {
  const { tr } = useUi();
  const reports = school.office.instructorAbsenceReports ?? [];
  if (!reports.length) return null;
  const recent = [
    ...reports.filter((report) => !report.acknowledgedAt),
    ...reports.filter((report) => report.acknowledgedAt),
  ].slice(0, 20);
  return (
    <section
      className="office-absence-list"
      aria-label={tr("Instructor absence reports")}
    >
      <h3>
        <CalendarX2 size={17} aria-hidden /> {tr("Instructor absence reports")}
      </h3>
      {recent.map((report, index) => (
        <AbsenceReport
          key={report.id}
          school={school}
          mutate={mutate}
          report={report}
          initiallyOpen={index === 0}
        />
      ))}
    </section>
  );
}

function AbsenceReport({
  school,
  mutate,
  report,
  initiallyOpen,
}: {
  school: Snapshot;
  mutate: Mutate;
  report: InstructorAbsenceReport;
  initiallyOpen: boolean;
}) {
  const { tr, language } = useUi();
  const [open, setOpen] = useState(initiallyOpen);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const instructor = school.instructors.find(
    (item) => item.id === report.instructorId,
  );
  const lessons = open ? affectedLessons(school, report) : [];
  return (
    <details
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
      className="office-absence-report"
    >
      <summary>
        <strong>{instructor?.name ?? tr("Instructor")}</strong>
        <span>
          {formatDay(report.date, undefined, language)} · {clock(report.start)}–
          {clock(report.end)}
        </span>
        {!report.acknowledgedAt && <small>{tr("New report")}</small>}
      </summary>
      {open && (
        <div className="office-absence-content">
          {lessons.length ? (
            <ul>
              {lessons.map((lesson) => (
                <Replacement
                  key={lesson.kind + ":" + lesson.id}
                  school={school}
                  mutate={mutate}
                  report={report}
                  lesson={lesson}
                />
              ))}
            </ul>
          ) : (
            <p className="muted">{tr("No lessons need reassignment.")}</p>
          )}
          <ErrorText error={error} />
          {!report.acknowledgedAt && (
            <Button
              size="small"
              variant="outline"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  await mutate({
                    type: "acknowledge-instructor-absence",
                    id: report.id,
                  });
                } catch (error) {
                  setError(errorMessage(error));
                } finally {
                  setBusy(false);
                }
              }}
            >
              {tr("Mark reviewed")}
            </Button>
          )}
        </div>
      )}
    </details>
  );
}

function Replacement({
  school,
  mutate,
  report,
  lesson,
}: {
  school: Snapshot;
  mutate: Mutate;
  report: InstructorAbsenceReport;
  lesson: ReturnType<typeof affectedLessons>[number];
}) {
  const { tr } = useUi();
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const choices = replacementOptions(school, lesson);
  const candidate = selected
    ? choices.find((item) => item.instructor.id === selected)
    : choices[0];
  const series =
    lesson.kind === "course"
      ? lesson.course.sessions.length > 1
      : (lesson.booking.packageDays ?? 1) > 1;
  return (
    <li className="office-absence-lesson">
      <strong>{tr(lesson.title)}</strong>
      <small>
        {lesson.slots
          .map(
            (slot) =>
              clock(slot.start) + "–" + clock(slot.start + slot.duration),
          )
          .join(" · ")}
      </small>
      {choices.length ? (
        <>
          <Field label={tr("Replacement instructor")}>
            <select
              value={candidate?.instructor.id ?? ""}
              disabled={busy}
              onChange={(event) => setSelected(event.target.value)}
            >
              {!candidate && (
                <option value="" disabled>
                  {tr("Choose a replacement")}
                </option>
              )}
              {choices.map(({ instructor }, index) => (
                <option key={instructor.id} value={instructor.id}>
                  {instructor.name}
                  {index === 0 ? " · " + tr("Best match") : ""}
                </option>
              ))}
            </select>
          </Field>
          {!!candidate?.reasons.length && (
            <p className="muted">
              {candidate.reasons
                .slice(0, 2)
                .map((reason) => tr(reason))
                .join(" · ")}
            </p>
          )}
          <Button
            size="small"
            disabled={busy || !candidate}
            onClick={async () => {
              if (!candidate) return;
              setBusy(true);
              setError("");
              try {
                await mutate({
                  type: "replace-absent-instructor",
                  reportId: report.id,
                  lessonId: lesson.id,
                  kind: lesson.kind,
                  instructorId: candidate.instructor.id,
                });
              } catch (error) {
                setError(errorMessage(error));
              } finally {
                setBusy(false);
              }
            }}
          >
            {tr(series ? "Assign for all sessions" : "Assign replacement")}
          </Button>
        </>
      ) : (
        <p className="muted">
          {tr(
            lesson.locked
              ? "This booking needs manual review."
              : "No available instructor meets this lesson’s requirements.",
          )}
        </p>
      )}
      <ErrorText error={error} />
    </li>
  );
}
