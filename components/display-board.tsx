"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Maximize,
  Minimize,
  TriangleAlert,
  Users,
} from "lucide-react";
import { clock } from "@/lib/model";
import { useUi } from "./app-language";
import { Avatar, cn } from "./ui";

export type DisplayLesson = {
  id: string;
  start: number;
  duration: number;
  title: string;
  detail: string;
  location: string;
  count: number;
  kind: "private" | "snowboard" | "group" | "pending";
};
type Window = { start: number; end: number };
export type DisplayRow = {
  id: string;
  name: string;
  color: number;
  shift: Window | null;
  breaks: Window[];
  absence: (Window & { reason: string; duty?: boolean }) | null;
  lessons: DisplayLesson[];
};

const ROTATE_SECONDS = 15;
const ROW = { regular: 46, compact: 28 };

function romeMinutes() {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Rome",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const value = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value ?? 0);
  return value("hour") * 60 + value("minute");
}

/** Current Europe/Rome wall-clock minute, refreshed every 20 seconds. */
export function useRomeMinutes() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(romeMinutes());
    tick();
    const timer = window.setInterval(tick, 20000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

/** Spread overlapping lessons over as few lanes as possible. */
function lanes(lessons: DisplayLesson[]) {
  const ends: number[] = [];
  const placed = lessons.map((lesson) => {
    let lane = ends.findIndex((end) => end <= lesson.start);
    if (lane < 0) lane = ends.push(0) - 1;
    ends[lane] = lesson.start + lesson.duration;
    return { lesson, lane };
  });
  return { placed, count: Math.max(1, ends.length) };
}

export function DisplayBoard({
  rows,
  unassigned,
  open,
  close,
  isToday,
  compact = false,
}: {
  rows: DisplayRow[];
  unassigned: DisplayLesson[];
  open: number;
  close: number;
  isToday: boolean;
  compact?: boolean;
}) {
  const ROW_HEIGHT = compact ? ROW.compact : ROW.regular;
  const LANE = compact ? 24 : 34;
  const [fullscreen, setFullscreen] = useState(false);
  useEffect(() => {
    const sync = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  const { tr } = useUi();
  const min = Math.floor(open / 60) * 60;
  const max = Math.ceil(close / 60) * 60;
  const span = max - min;
  const pct = (minute: number) =>
    (100 * (Math.min(Math.max(minute, min), max) - min)) / span;
  const hours = Array.from({ length: span / 60 + 1 }, (_, n) => min + n * 60);

  const now = useRomeMinutes();

  // Fit as many instructor rows as the screen holds, then rotate pages.
  const body = useRef<HTMLDivElement>(null);
  const queueLanes = lanes(unassigned).count;
  const [perPage, setPerPage] = useState(rows.length || 1);
  useLayoutEffect(() => {
    const element = body.current;
    if (!element) return;
    const measure = () => {
      const available =
        window.innerHeight - element.getBoundingClientRect().top - 56;
      setPerPage(Math.max(4, Math.floor(available / ROW_HEIGHT)));
    };
    document.addEventListener("fullscreenchange", measure);
    measure();
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("resize", measure);
      document.removeEventListener("fullscreenchange", measure);
    };
  }, [queueLanes, ROW_HEIGHT]);
  const pages = Math.max(1, Math.ceil(rows.length / perPage));
  const [page, setPage] = useState(0);
  const [rotate, setRotate] = useState(true);
  const current = Math.min(page, pages - 1);
  useEffect(() => {
    if (!rotate || pages < 2) return;
    const timer = window.setInterval(
      () => setPage((value) => (value + 1) % pages),
      ROTATE_SECONDS * 1000,
    );
    return () => window.clearInterval(timer);
  }, [rotate, pages]);
  const visible = rows.slice(current * perPage, (current + 1) * perPage);

  const showNow = isToday && now !== null && now >= min && now <= max;
  const phase = (lesson: DisplayLesson) =>
    !showNow
      ? ""
      : lesson.start + lesson.duration <= now
        ? "done"
        : lesson.start <= now
          ? "live"
          : "";

  const block = (lesson: DisplayLesson, lane = 0, laneCount = 1) => (
    <div
      key={lesson.id}
      className={cn("display-lesson", lesson.kind, phase(lesson))}
      style={{
        left: pct(lesson.start) + "%",
        width: pct(lesson.start + lesson.duration) - pct(lesson.start) + "%",
        top: (100 * lane) / laneCount + "%",
        height: 100 / laneCount + "%",
      }}
      title={`${clock(lesson.start)}–${clock(lesson.start + lesson.duration)} · ${lesson.title} · ${lesson.detail} · ${lesson.location}`}
    >
      <strong>{lesson.title}</strong>
      <small>
        {clock(lesson.start)} · {lesson.location}
        {lesson.count > 1 && (
          <span className="display-count">
            <Users size={11} aria-hidden /> {lesson.count}
          </span>
        )}
      </small>
    </div>
  );

  const queue = lanes(unassigned);

  return (
    <section
      className={cn("display-board panel", compact && "compact")}
      aria-label={tr("Instructor timetable")}
    >
      <div className="display-row display-axis">
        <div className="display-name">
          {showNow && <span className="display-clock">{clock(now!)}</span>}
        </div>
        <div className="display-track">
          {hours.map((hour) => (
            <span key={hour} style={{ left: pct(hour) + "%" }}>
              {clock(hour)}
            </span>
          ))}
        </div>
      </div>
      <div className="display-body">
        {showNow && (
          <div className="display-now-layer" aria-hidden>
            <div className="display-now" style={{ left: pct(now!) + "%" }} />
          </div>
        )}
        {unassigned.length > 0 && (
          <div
            className="display-row display-unassigned"
            style={{ height: Math.max(ROW_HEIGHT, queue.count * 22 + 6) }}
          >
            <div className="display-name">
              <TriangleAlert size={18} aria-hidden />
              <div>
                <strong>{tr("Unassigned")}</strong>
                <small>
                  {tr("{count} lessons need an instructor", {
                    count: unassigned.length,
                  })}
                </small>
              </div>
            </div>
            <div className="display-track">
              {queue.placed.map(({ lesson, lane }) =>
                block(lesson, lane, queue.count),
              )}
            </div>
          </div>
        )}
        <div ref={body}>
          {visible.map((row) => {
            const rowLanes = lanes(row.lessons);
            return (
              <div
                className="display-row"
                key={row.id}
                style={{
                  height: Math.max(ROW_HEIGHT, rowLanes.count * LANE),
                }}
              >
                <div className="display-name">
                  <Avatar name={row.name} color={row.color} size="small" />
                  <div>
                    <strong>{row.name}</strong>
                    <small>
                      {row.absence
                        ? row.absence.reason
                        : row.shift
                          ? clock(row.shift.start) + "–" + clock(row.shift.end)
                          : tr("Off duty")}
                    </small>
                  </div>
                </div>
                <div className="display-track">
                  {hours.slice(1, -1).map((hour) => (
                    <i
                      key={hour}
                      className="display-hour"
                      style={{ left: pct(hour) + "%" }}
                    />
                  ))}
                  {row.shift ? (
                    <>
                      <i
                        className="display-off"
                        style={{ left: 0, width: pct(row.shift.start) + "%" }}
                      />
                      <i
                        className="display-off"
                        style={{
                          left: pct(row.shift.end) + "%",
                          right: 0,
                        }}
                      />
                      {row.breaks.map((item) => (
                        <i
                          key={item.start}
                          className="display-break"
                          style={{
                            left: pct(item.start) + "%",
                            width: pct(item.end) - pct(item.start) + "%",
                          }}
                        />
                      ))}
                    </>
                  ) : (
                    <i className="display-off" style={{ left: 0, right: 0 }} />
                  )}
                  {row.absence && (
                    <div
                      className={cn(
                        "display-absence",
                        row.absence.duty && "duty",
                      )}
                      style={{
                        left: pct(row.absence.start) + "%",
                        width:
                          pct(row.absence.end) - pct(row.absence.start) + "%",
                      }}
                    >
                      {row.absence.reason}
                    </div>
                  )}
                  {rowLanes.placed.map(({ lesson, lane }) =>
                    block(lesson, lane, rowLanes.count),
                  )}
                </div>
              </div>
            );
          })}
        </div>
        {!rows.length && !unassigned.length && (
          <p className="display-empty">{tr("No lessons scheduled")}</p>
        )}
      </div>
      <footer className="display-footer">
        <div className="display-legend">
          <span>
            <i className="private" aria-hidden /> {tr("Ski")}
          </span>
          <span>
            <i className="snowboard" aria-hidden /> {tr("Snowboard")}
          </span>
          <span>
            <i className="group" aria-hidden /> {tr("Group")}
          </span>
          <span>
            <i className="pending" aria-hidden /> {tr("Pending")}
          </span>
        </div>
        {pages > 1 && (
          <div className="display-pager">
            <button
              type="button"
              className="button ghost icon-button"
              aria-label={tr("Previous page")}
              onClick={() => setPage((current - 1 + pages) % pages)}
            >
              <ChevronLeft size={17} aria-hidden />
            </button>
            <span>
              {tr("Page {page} of {pages}", {
                page: current + 1,
                pages,
              })}
              {" · "}
              {tr("{count} instructors", { count: rows.length })}
            </span>
            <button
              type="button"
              className="button ghost icon-button"
              aria-label={tr("Next page")}
              onClick={() => setPage((current + 1) % pages)}
            >
              <ChevronRight size={17} aria-hidden />
            </button>
            <button
              type="button"
              className="button ghost icon-button"
              aria-pressed={rotate}
              aria-label={
                rotate ? tr("Pause page rotation") : tr("Rotate pages")
              }
              onClick={() => setRotate(!rotate)}
            >
              {rotate ? (
                <Pause size={16} aria-hidden />
              ) : (
                <Play size={16} aria-hidden />
              )}
            </button>
            {rotate && (
              <span
                key={current}
                className="display-progress"
                style={{ animationDuration: ROTATE_SECONDS + "s" }}
                aria-hidden
              />
            )}
          </div>
        )}
        <button
          type="button"
          className="button outline small display-fullscreen"
          onClick={() =>
            void (document.fullscreenElement
              ? document.exitFullscreen()
              : document.documentElement.requestFullscreen())
          }
        >
          {fullscreen ? (
            <Minimize size={15} aria-hidden />
          ) : (
            <Maximize size={15} aria-hidden />
          )}{" "}
          {fullscreen ? tr("Exit full screen") : tr("Full screen")}
        </button>
      </footer>
    </section>
  );
}
