"use client";
import { useEffect, useRef, useState } from "react";
import {
  ArrowDownRight,
  ArrowLeft,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  House,
  MapPin,
  MessageCircle,
  MountainSnow,
  Snowflake,
  UserRound,
  Users,
  Waypoints,
} from "lucide-react";
import { clock, formatDay, languageNames, shiftDate } from "@/lib/model";
import type { PilotData, PilotLesson } from "@/lib/pilot-model";
import { Avatar, Badge, Button, Empty, ErrorText, cn } from "./ui";
import { SignOut } from "./login";
import { ChatThread } from "./chat-thread";

const tabs = [
  { id: "home", label: "Home", icon: House },
  { id: "schedule", label: "Timetable", icon: CalendarDays },
  { id: "chats", label: "Chats", icon: MessageCircle },
  { id: "profile", label: "Profile", icon: UserRound },
] as const;

type PilotView = (typeof tabs)[number]["id"];

export function SkiPilot({ initial }: { initial: PilotData }) {
  const [data, setData] = useState(initial);
  const [date, setDate] = useState(initial.today);
  const [homeDate, setHomeDate] = useState<string | null>(null);
  const [view, setView] = useState<PilotView>("home");
  const [thread, setThread] = useState("");
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(initial.today);
  const attendanceRevision = useRef(0);
  const person = data.instructor;
  const current = data.threads.find((t) => t.id === thread);
  const scheduleDate = view === "home" ? (homeDate ?? data.today) : date;
  const isToday = scheduleDate === data.today;
  const loading = scheduleDate !== loaded;
  const hours =
    data.lessons.reduce((sum, lesson) => sum + lesson.duration, 0) / 60;
  const participants = data.lessons.reduce(
    (sum, lesson) =>
      sum +
      lesson.parties.reduce((total, party) => total + party.people.length, 0),
    0,
  );

  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      if (document.hidden) return;
      const revision = attendanceRevision.current;
      try {
        const response = await fetch(
          "/api/pilot?date=" + encodeURIComponent(scheduleDate),
          {
            cache: "no-store",
            signal: controller.signal,
          },
        );
        if (response.status === 401) {
          location.replace("/login?workspace=pilot");
          return;
        }
        const next = await response.json();
        if (!response.ok) throw new Error(next.error);
        if (
          !controller.signal.aborted &&
          attendanceRevision.current === revision
        ) {
          setData(next);
          setLoaded(scheduleDate);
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
  }, [scheduleDate]);

  function goTo(next: PilotView) {
    setView(next);
    if (next === "chats") setThread("");
    if (next === "home") setHomeDate(null);
    window.scrollTo(0, 0);
  }

  function openTimetable(day: string) {
    setDate(day);
    goTo("schedule");
  }

  function openConversation(id: string) {
    setThread(id);
    setView("chats");
    if (window.matchMedia("(max-width: 760px)").matches) window.scrollTo(0, 0);
  }

  async function markAbsence(
    lesson: PilotLesson,
    reservationId: string,
    participantId: string,
    absent: boolean,
  ) {
    const response = await fetch("/api/pilot", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        reservationId,
        sessionId: lesson.id,
        participantId,
        date: lesson.date,
        start: lesson.start,
        absent,
      }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    attendanceRevision.current++;
    setData((current) => ({
      ...current,
      lessons: current.lessons.map((item) =>
        item.id === lesson.id &&
        item.date === lesson.date &&
        item.start === lesson.start
          ? {
              ...item,
              parties: item.parties.map((party) =>
                party.id === reservationId
                  ? {
                      ...party,
                      people: party.people.map((person) =>
                        person.id === participantId
                          ? { ...person, absent }
                          : person,
                      ),
                    }
                  : party,
              ),
            }
          : item,
      ),
    }));
  }

  const lessons = loading ? (
    <div className="loading" role="status">
      Loading timetable…
    </div>
  ) : data.lessons.length ? (
    <div className="pilot-lessons">
      {data.lessons.map((lesson) => (
        <LessonCard
          key={lesson.id}
          lesson={lesson}
          open={expanded === lesson.id}
          toggle={() => setExpanded(expanded === lesson.id ? null : lesson.id)}
          message={openConversation}
          markAbsence={markAbsence}
        />
      ))}
    </div>
  ) : (
    <Empty title="No lessons scheduled">
      {data.absent
        ? "You have an unavailable period on this day."
        : "Choose another date to see your lessons."}
    </Empty>
  );

  return (
    <div className="pilot-app">
      <header className="pilot-header">
        <div className="pilot-wrap pilot-top">
          <div className="pilot-brand">
            <span>
              <Waypoints size={22} aria-hidden />
            </span>
            <div>
              <strong>Ski Pilot</strong>
              <small>{data.school}</small>
            </div>
          </div>
          <button
            type="button"
            className="pilot-account"
            aria-label="Open instructor profile"
            onClick={() => goTo("profile")}
          >
            <Avatar name={person.name} color={person.color} />
          </button>
        </div>
      </header>
      <main
        className={cn(
          "pilot-wrap pilot-main",
          view === "chats" && current && "pilot-main-thread",
        )}
      >
        <ErrorText error={error} />
        {view === "home" && (
          <>
            <div className="pilot-page-heading pilot-home-heading">
              <h1>Hi, {person.name.split(" ")[0]}.</h1>
              <time dateTime={data.today}>
                {formatDay(data.today, {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                })}
              </time>
            </div>
            <section
              className="panel pilot-schedule pilot-home-schedule"
              aria-labelledby="pilot-today-heading"
            >
              <header className="panel-header">
                <div>
                  <h2 id="pilot-today-heading">
                    {isToday
                      ? "Today’s timetable"
                      : formatDay(scheduleDate, {
                          weekday: "long",
                          day: "numeric",
                          month: "long",
                        })}
                  </h2>
                  <p>{loading ? "Resort time" : workingHours(data)}</p>
                </div>
                <Button
                  size="small"
                  variant="outline"
                  onClick={() => openTimetable(scheduleDate)}
                >
                  Full timetable <ChevronRight size={15} aria-hidden />
                </Button>
              </header>
              <WeekStrip
                date={scheduleDate}
                today={data.today}
                openDay={setHomeDate}
              />
              <div className="pilot-home-agenda">{lessons}</div>
            </section>
            <section
              className="pilot-metrics"
              aria-label="Daily teaching overview"
            >
              {[
                {
                  icon: CalendarDays,
                  color: "blue",
                  label: "Lessons",
                  value: data.lessons.length,
                },
                {
                  icon: Clock3,
                  color: "green",
                  label: "Teaching time",
                  value:
                    hours.toLocaleString("en", { maximumFractionDigits: 2 }) +
                    " h",
                },
                {
                  icon: Users,
                  color: "violet",
                  label: "Participants",
                  value: participants,
                },
              ].map(({ icon: Icon, color, label, value }) => (
                <div className="panel" key={label}>
                  <span className={cn("tile-icon", color)}>
                    <Icon size={18} aria-hidden />
                  </span>
                  <div>
                    <small>{label}</small>
                    <strong>{loading ? "—" : value}</strong>
                  </div>
                </div>
              ))}
            </section>
          </>
        )}
        {view === "schedule" && (
          <>
            <div className="pilot-page-heading">
              <h1>Timetable</h1>
            </div>
            <section
              className="panel pilot-schedule"
              aria-label="Assigned lessons"
            >
              <header className="panel-header">
                <div>
                  <h2>
                    {formatDay(date, {
                      weekday: "long",
                      day: "numeric",
                      month: "long",
                    })}
                  </h2>
                  <p>{loading ? "Resort time" : workingHours(data)}</p>
                </div>
                <div className="heading-actions">
                  <Button
                    size="icon"
                    variant="outline"
                    aria-label="Previous day"
                    onClick={() => setDate(shiftDate(date, -1))}
                  >
                    <ChevronLeft size={17} aria-hidden />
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
                    <ChevronRight size={17} aria-hidden />
                  </Button>
                </div>
              </header>
              <WeekStrip date={date} today={data.today} openDay={setDate} />
              {lessons}
            </section>
          </>
        )}
        {view === "chats" && (
          <>
            <div className="pilot-page-heading pilot-inbox-heading">
              <h1>Chats</h1>
            </div>
            <div className={cn("pilot-inbox", current && "has-thread")}>
              <section
                className="panel pilot-conversations"
                aria-label="Student conversations"
              >
                {data.threads.length ? (
                  data.threads.map((t) => (
                    <button
                      type="button"
                      className={cn(
                        "thread-row",
                        t.id === thread && "selected",
                      )}
                      aria-current={t.id === thread ? "true" : undefined}
                      key={t.id}
                      onClick={() => openConversation(t.id)}
                    >
                      <Avatar name={t.student} color={3} />
                      <span>
                        <strong>{t.student}</strong>
                        <small>{t.preview}</small>
                      </span>
                      <ChevronRight size={16} aria-hidden />
                    </button>
                  ))
                ) : (
                  <Empty title="No current conversations" />
                )}
              </section>
              {current ? (
                <div className="pilot-chat">
                  <Button
                    className="pilot-chat-back"
                    variant="ghost"
                    size="small"
                    onClick={() => goTo("chats")}
                  >
                    <ArrowLeft size={18} aria-hidden /> All chats
                  </Button>
                  <ChatThread
                    key={current.id}
                    name={current.student}
                    endpoint={
                      "/api/pilot?thread=" + encodeURIComponent(current.id)
                    }
                    meetupEndpoint={
                      "/api/meetup?booking=" + encodeURIComponent(current.id)
                    }
                    payload={{ reservationId: current.id }}
                    side="instructor"
                  />
                </div>
              ) : (
                <section className="panel pilot-chat-empty">
                  <Empty title="Select a conversation">
                    Choose a booking to message a student or open the meet-up
                    map.
                  </Empty>
                </section>
              )}
            </div>
          </>
        )}
        {view === "profile" && (
          <>
            <div className="pilot-page-heading">
              <h1>Profile</h1>
            </div>
            <section className="panel pilot-profile">
              <div className="pilot-profile-identity">
                <Avatar name={person.name} color={person.color} size="large" />
                <div>
                  <h2>{person.name}</h2>
                  <p>Instructor</p>
                </div>
              </div>
              <dl className="pilot-profile-info">
                <div>
                  <MountainSnow size={20} aria-hidden />
                  <div>
                    <dt>Ski school</dt>
                    <dd>{data.school}</dd>
                  </div>
                </div>
                {person.specializations && (
                  <div>
                    <Snowflake size={20} aria-hidden />
                    <div>
                      <dt>Specializations</dt>
                      <dd>{person.specializations}</dd>
                    </div>
                  </div>
                )}
              </dl>
              <SignOut />
            </section>
          </>
        )}
      </main>
      <nav className="pilot-nav" aria-label="Instructor workspace">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            type="button"
            key={id}
            aria-current={view === id ? "page" : undefined}
            onClick={() => goTo(id)}
          >
            <span className="pilot-nav-icon">
              <Icon size={21} aria-hidden />
            </span>
            <span>{label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

function workingHours(data: PilotData) {
  return data.working
    ? clock(data.working.start) +
        "–" +
        clock(data.working.end) +
        " · Resort time"
    : "Resort time";
}

function WeekStrip({
  date,
  today,
  openDay,
}: {
  date: string;
  today: string;
  openDay: (day: string) => void;
}) {
  const mondayOffset = (new Date(date + "T12:00:00Z").getUTCDay() + 6) % 7;
  return (
    <div className="pilot-week">
      {Array.from({ length: 7 }, (_, index) =>
        shiftDate(date, index - mondayOffset),
      ).map((day) => (
        <button
          type="button"
          key={day}
          aria-label={formatDay(day, {
            weekday: "long",
            day: "numeric",
            month: "long",
          })}
          aria-current={day === today ? "date" : undefined}
          aria-pressed={day === date}
          className={day === date ? "selected" : ""}
          onClick={() => openDay(day)}
        >
          <span>{formatDay(day, { weekday: "short" })}</span>
          <strong>{formatDay(day, { day: "numeric" })}</strong>
        </button>
      ))}
    </div>
  );
}

function LessonCard({
  lesson,
  open,
  toggle,
  message,
  markAbsence,
}: {
  lesson: PilotLesson;
  open: boolean;
  toggle: () => void;
  message: (id: string) => void;
  markAbsence: (
    lesson: PilotLesson,
    reservationId: string,
    participantId: string,
    absent: boolean,
  ) => Promise<void>;
}) {
  const [pending, setPending] = useState<string | null>(null);
  const [attendanceError, setAttendanceError] = useState("");
  async function record(
    reservationId: string,
    participantId: string,
    absent: boolean,
  ) {
    setPending(participantId);
    setAttendanceError("");
    try {
      await markAbsence(lesson, reservationId, participantId, absent);
    } catch (error) {
      setAttendanceError(
        error instanceof Error
          ? error.message
          : "Attendance could not be updated.",
      );
    } finally {
      setPending(null);
    }
  }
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
                <div className="pilot-roster-contact">
                  <strong>{p.customer}</strong>
                  <Button
                    size="small"
                    variant="outline"
                    onClick={() => message(p.id)}
                  >
                    <MessageCircle size={14} /> Message
                  </Button>
                </div>
                {p.people.map((person) => (
                  <div key={person.id} className="pilot-attendance-row">
                    <span>
                      {person.name}
                      <small>
                        {person.age} · {person.level} ·{" "}
                        {languageNames[person.language]}
                      </small>
                      {person.absent && (
                        <strong className="pilot-absent-label">Absent</strong>
                      )}
                    </span>
                    <Button
                      size="small"
                      variant="outline"
                      aria-label={
                        (person.absent
                          ? "Clear absence for "
                          : "Mark absent for ") + person.name
                      }
                      disabled={pending !== null}
                      onClick={() =>
                        void record(p.id, person.id, !person.absent)
                      }
                    >
                      {pending === person.id
                        ? "Saving…"
                        : person.absent
                          ? "Clear absence"
                          : "Mark absent"}
                    </Button>
                  </div>
                ))}
              </div>
            ))}
            <ErrorText error={attendanceError} />
          </div>
        )}
      </div>
    </article>
  );
}
