"use client";

import { useEffect, useState, type RefObject } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { clock, formatDay } from "@/lib/model";
import { useUi } from "./app-language";
import { Button } from "./ui";

export function PlannerTimeline({
  viewport,
  viewportId,
  days,
  start,
  end,
  open,
  close,
  detailed,
  onScale,
}: {
  viewport: RefObject<HTMLDivElement | null>;
  viewportId: string;
  days: string[];
  start: number;
  end: number;
  open: number;
  close: number;
  detailed: boolean;
  onScale: (detailed: boolean) => void;
}) {
  const { tr, language } = useUi();
  const [view, setView] = useState({ left: 0, max: 0, visible: 0, total: 0 });
  useEffect(() => {
    const element = viewport.current;
    const grid = element?.querySelector<HTMLElement>(".planner-grid");
    const pinned = grid?.querySelector<HTMLElement>(
      ".plan-head.instructor-sticky",
    );
    if (!element || !grid || !pinned) return;

    const read = () => {
      const next = {
        left: Math.round(element.scrollLeft),
        max: Math.max(0, element.scrollWidth - element.clientWidth),
        visible: Math.max(0, element.clientWidth - pinned.offsetWidth),
        total: Math.max(0, element.scrollWidth - pinned.offsetWidth),
      };
      setView((prev) =>
        prev.left === next.left &&
        prev.max === next.max &&
        prev.visible === next.visible &&
        prev.total === next.total
          ? prev
          : next,
      );
    };

    const observer = new ResizeObserver(read);
    observer.observe(element);
    observer.observe(grid);
    element.addEventListener("scroll", read, { passive: true });
    return () => {
      observer.disconnect();
      element.removeEventListener("scroll", read);
    };
  }, [viewport]);

  const dayView = days.length === 1;
  const position = Math.min(view.left, view.max);
  function goTo(left: number) {
    viewport.current?.scrollTo({ left });
  }
  function step(direction: number) {
    goTo(position + direction * Math.max(72, Math.floor(view.visible * 0.74)));
  }

  const fraction = (px: number) => Math.min(1, px / Math.max(view.total, 1));
  const first = view.max ? fraction(position) : 0;
  const last = view.max ? fraction(position + view.visible) : 1;
  let label: string;
  if (dayView) {
    const toMinutes = (value: number) => start + value * (end - start);
    const visibleStart = Math.max(open, Math.floor(toMinutes(first) / 15) * 15);
    const visibleEnd = Math.min(close, Math.ceil(toMinutes(last) / 15) * 15);
    label = tr("{start}–{end} visible", {
      start: clock(visibleStart),
      end: clock(visibleEnd),
    });
  } else {
    const dateLabel = (day: string) =>
      formatDay(
        day,
        { weekday: "short", day: "numeric", month: "short" },
        language,
      );
    const from = dateLabel(
      days[Math.min(days.length - 1, Math.floor(first * days.length))],
    );
    const to = dateLabel(days[Math.max(0, Math.ceil(last * days.length) - 1)]);
    label = from === to ? from : from + " – " + to;
  }

  return (
    <div className="planner-timeline">
      <div className="planner-timeline-controls">
        <span className="planner-time-label">{label}</span>
        {dayView && (
          <div
            className="segmented"
            role="group"
            aria-label={tr("Timetable scale")}
          >
            <button
              type="button"
              aria-pressed={!detailed}
              className={!detailed ? "selected" : ""}
              onClick={() => onScale(false)}
            >
              {tr("Fit day")}
            </button>
            <button
              type="button"
              aria-pressed={detailed}
              className={detailed ? "selected" : ""}
              onClick={() => onScale(true)}
            >
              {tr("Larger slots")}
            </button>
          </div>
        )}
      </div>
      {view.max > 1 && (
        <div className="planner-timeline-scroll">
          <Button
            variant="outline"
            size="icon"
            aria-label={tr("Scroll timetable left")}
            aria-controls={viewportId}
            disabled={position <= 0}
            onClick={() => step(-1)}
          >
            <ChevronLeft size={17} aria-hidden />
          </Button>
          <input
            type="range"
            min={0}
            max={view.max}
            value={position}
            aria-label={tr("Timetable position")}
            aria-valuetext={label}
            aria-controls={viewportId}
            onChange={(event) => goTo(Number(event.target.value))}
            onKeyDown={(event) => {
              if (event.key !== "ArrowLeft" && event.key !== "ArrowRight")
                return;
              event.preventDefault();
              goTo(position + (event.key === "ArrowRight" ? 48 : -48));
            }}
          />
          <Button
            variant="outline"
            size="icon"
            aria-label={tr("Scroll timetable right")}
            aria-controls={viewportId}
            disabled={position >= view.max}
            onClick={() => step(1)}
          >
            <ChevronRight size={17} aria-hidden />
          </Button>
        </div>
      )}
    </div>
  );
}
