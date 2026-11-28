"use client";
import { useEffect, useState } from "react";
import {
  ArrowDownRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  MapPin,
  MessageCircle,
  MountainSnow,
  Snowflake,
  Users,
  Waypoints,
} from "lucide-react";
import { clock, formatDay, languageNames, shiftDate } from "@/lib/model";
import type { PilotData, PilotLesson } from "@/lib/pilot-model";
import { Avatar, Badge, Button, Empty, ErrorText, cn } from "./ui";
import { SignOut } from "./login";
import { ChatThread } from "./chat-thread";

export function SkiPilot({ initial }: { initial: PilotData }) {
  const [data, setData] = useState(initial);
  const [date, setDate] = useState(initial.today);
  const [view, setView] = useState<"schedule" | "messages">("schedule");
  const [thread, setThread] = useState("");
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(initial.today);
  const person = data.instructor;
  const current = data.threads.find((t) => t.id === thread);
  const lessonMinutes = data.lessons.reduce((n, l) => n + l.duration, 0);
  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      if (document.hidden) return;
      try {
        const r = await fetch("/api/pilot?date=" + encodeURIComponent(date), {
          cache: "no-store",
          signal: controller.signal,
        });
        if (r.status === 401) {
          location.replace("/login?workspace=pilot");
          return;
        }
        const next = await r.json();
        if (!r.ok) throw new Error(next.error);
        if (!controller.signal.aborted) {
          setData(next);
          setLoaded(date);
          setError("");
        }
      } catch (e) {
        if (!controller.signal.aborted)
          setError(e instanceof Error ? e.message : "Schedule unavailable.");
      }
    }
    void refresh();
    const id = setInterval(refresh, 6000);
    window.addEventListener("focus", refresh);
    return () => {
      controller.abort();
      clearInterval(id);
      window.removeEventListener("focus", refresh);
    };
  }, [date]);

  function openConversation(id: string) {
    setThread(id);
    setView("messages");
  }
  return (
    <div className="pilot-app">
      <header className="pilot-header">
        <div className="pilot-wrap pilot-top">
          <div className="pilot-brand">
            <span>
              <Waypoints size={21} />
            </span>
            <div>
              <strong>Ski Pilot</strong>
              <small>{data.school}</small>
            </div>
          </div>
          <nav className="pilot-nav" aria-label="Instructor workspace">
            <button
              className={view === "schedule" ? "selected" : ""}
              onClick={() => setView("schedule")}
            >
              <CalendarDays size={16} /> Timetable
            </button>
            <button
              className={view === "messages" ? "selected" : ""}
              onClick={() => setView("messages")}
            >
              <MessageCircle size={16} /> Messages
            </button>
          </nav>
          <div className="pilot-account">
            <Avatar name={person.name} color={person.color} />
            <SignOut />
          </div>
        </div>
      </header>
      <main className="pilot-wrap pilot-main">
        <div className="pilot-hero">
          <div>
            <div className="pilot-hero-label">
              <MountainSnow size={15} /> {data.school}
            </div>
            <h1>
              {view === "schedule"
                ? `Your timetable, ${person.name.split(" ")[0]}.`
                : "Student messages"}
            </h1>
            <p>
              {view === "schedule"
                ? "Your assigned lessons and meeting points in one place."
                : "Coordinate meeting points and lesson details with your students."}
            </p>
          </div>
          <div className="pilot-hero-date">
            <CalendarDays size={17} />
            {formatDay(date, {
              weekday: "long",
              day: "numeric",
              month: "long",
            })}
          </div>
        </div>
        <ErrorText error={error} />
        {view === "schedule" ? (
          <>
            <div className="pilot-metrics">
              <div className="panel">
                <span className="tile-icon blue">
                  <CalendarDays size={18} />
                </span>
                <div>
                  <small>Lessons</small>
                  <strong>{loaded === date ? data.lessons.length : "—"}</strong>
                </div>
              </div>
              <div className="panel">
                <span className="tile-icon green">
                  <Clock3 size={18} />
                </span>
                <div>
                  <small>Teaching time</small>
                  <strong>
                    {loaded === date
                      ? (lessonMinutes / 60).toLocaleString("en", {
                          maximumFractionDigits: 2,
                        }) + " h"
                      : "—"}
                  </strong>
                </div>
              </div>
              <div className="panel">
                <span className="tile-icon violet">
                  <Users size={18} />
                </span>
                <div>
                  <small>Participants</small>
                  <strong>
                    {loaded === date
                      ? data.lessons.reduce(
                          (n, l) =>
                            n +
                            l.parties.reduce((m, p) => m + p.people.length, 0),
                          0,
                        )
                      : "—"}
                  </strong>
                </div>
              </div>
            </div>
            <section className="panel pilot-schedule">
              <header className="panel-header">
                <div>
                  <h2>My schedule</h2>
                  <p>
                    {loaded === date && data.working
                      ? clock(data.working.start) +
                        "–" +
                        clock(data.working.end) +
                        " · Europe/Rome"
                      : "Europe/Rome"}
                  </p>
                </div>
                <div className="heading-actions">
                  <Button
                    size="icon"
                    variant="outline"
                    aria-label="Previous day"
                    onClick={() => setDate(shiftDate(date, -1))}
                  >
                    <ChevronLeft size={16} />
                  </Button>
                  <Button
                    size="small"
                    variant="outline"
                    onClick={() => setDate(data.today)}
                  >
                    Today
                  </Button>
                  <Button
                    size="icon"
                    variant="outline"
                    aria-label="Next day"
                    onClick={() => setDate(shiftDate(date, 1))}
                  >
                    <ChevronRight size={16} />
                  </Button>
                </div>
              </header>
              <div className="pilot-week">
                {Array.from({ length: 7 }, (_, n) =>
                  shiftDate(
                    date,
                    n - ((new Date(date + "T12:00:00Z").getUTCDay() + 6) % 7),
                  ),
                ).map((d) => (
                  <button
                    key={d}
                    aria-pressed={d === date}
                    className={d === date ? "selected" : ""}
                    onClick={() => setDate(d)}
                  >
                    <span>{formatDay(d, { weekday: "short" })}</span>
                    <strong>{formatDay(d, { day: "numeric" })}</strong>
                  </button>
                ))}
              </div>
              {loaded !== date ? (
                <div className="loading">Loading timetable…</div>
              ) : data.lessons.length ? (
                <div className="pilot-lessons">
                  {data.lessons.map((lesson) => (
                    <LessonCard
                      key={lesson.id}
                      lesson={lesson}
                      open={expanded === lesson.id}
                      toggle={() =>
                        setExpanded(expanded === lesson.id ? null : lesson.id)
                      }
                      message={openConversation}
                    />
                  ))}
                </div>
              ) : (
                <Empty title="No lessons scheduled">
                  {data.absent
                    ? "You have an unavailable period on this day."
                    : "Choose another date to see your lessons."}
                </Empty>
              )}
            </section>
          </>
        ) : (
          <div className="pilot-inbox">
            <section className="panel pilot-conversations">
              <header className="panel-header">
                <div>
                  <h2>Conversations</h2>
                  <p>For your assigned lessons</p>
                </div>
              </header>
              {data.threads.length ? (
                data.threads.map((t) => (
                  <button
                    className={cn("thread-row", t.id === thread && "selected")}
                    key={t.id}
                    onClick={() => setThread(t.id)}
                  >
                    <Avatar name={t.student} color={3} />
                    <span>
                      <strong>{t.student}</strong>
                      <small>{t.preview}</small>
                    </span>
                    <ChevronRight size={15} />
                  </button>
                ))
              ) : (
                <Empty title="No current conversations" />
              )}
            </section>
            {current ? (
              <ChatThread
                key={current.id}
                name={current.student}
                endpoint={"/api/pilot?thread=" + encodeURIComponent(current.id)}
                meetupEndpoint={
                  "/api/meetup?booking=" + encodeURIComponent(current.id)
                }
                payload={{ reservationId: current.id }}
                side="instructor"
              />
            ) : (
              <section className="panel">
                <Empty title="Select a conversation">
                  Messages stay with the instructor assigned to the lesson.
                </Empty>
              </section>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
function LessonCard({
  lesson,
  open,
  toggle,
  message,
}: {
  lesson: PilotLesson;
  open: boolean;
  toggle: () => void;
  message: (id: string) => void;
}) {
  const total = lesson.parties.reduce((n, p) => n + p.people.length, 0);
  return (
    <article className="pilot-lesson">
      <div className="pilot-start">
        <strong>{clock(lesson.start)}</strong>
        <span>{clock(lesson.start + lesson.duration)}</span>
      </div>
      <div className={cn("pilot-lesson-card", lesson.group && "course")}>
        <button
          className="pilot-lesson-button"
          onClick={toggle}
          aria-expanded={open}
        >
          <span className={cn("tile-icon", lesson.group ? "green" : "blue")}>
            {lesson.group ? <Users size={17} /> : <Snowflake size={17} />}
          </span>
          <span>
            <strong>{lesson.title}</strong>
            <small>
              <MapPin size={13} /> {lesson.location} · {total}{" "}
              {total === 1 ? "participant" : "participants"}
            </small>
          </span>
          <Badge value={lesson.status} />
          <ArrowDownRight size={16} />
        </button>
        {open && (
          <div className="pilot-lesson-detail">
            <p>
              <MapPin size={16} /> {lesson.meetingPoint}
            </p>
            {lesson.parties.map((p) => (
              <div className="pilot-roster" key={p.id}>
                <div>
                  <strong>{p.customer}</strong>
                  <small>
                    {p.people
                      .map(
                        (x) =>
                          x.name +
                          " · " +
                          x.age +
                          " · " +
                          x.level +
                          " · " +
                          languageNames[x.language],
                      )
                      .join(" / ")}
                  </small>
                </div>
                <Button
                  size="small"
                  variant="outline"
                  onClick={() => message(p.id)}
                >
                  <MessageCircle size={14} /> Message
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>
    </article>
  );
}
