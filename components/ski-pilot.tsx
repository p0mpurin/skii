"use client";
import { LanguagePicker, useUi } from "@/components/app-language";
import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ArrowLeft,
  CalendarDays,
  CalendarX2,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  ClockPlus,
  House,
  MapPin,
  MessageCircle,
  MountainSnow,
  Snowflake,
  UserRound,
  UserX,
  Users,
} from "lucide-react";
import { clock, formatDay, languageNames, shiftDate } from "@/lib/model";
import type {
  PilotData,
  PilotLesson,
  PilotLessonAction,
} from "@/lib/pilot-model";
import { Avatar, Badge, Button, Empty, ErrorText, cn } from "./ui";
import { SignOut } from "./login";
import { ChatThread } from "./chat-thread";
import { PilotAbsenceReport } from "./pilot-absence-report";
import { TeachingProfileForm } from "./teaching-profile";

const tabs = [
  { id: "home", label: "Home", icon: House },
  { id: "schedule", label: "Calendar", icon: CalendarDays },
  { id: "chats", label: "Chats", icon: MessageCircle },
  { id: "profile", label: "Profile", icon: UserRound },
] as const;

type PilotView = (typeof tabs)[number]["id"];

export function SkiPilot({ initial }: { initial: PilotData }) {
  const { tr, language } = useUi();
  const [data, setData] = useState(initial);
  const [date, setDate] = useState(initial.today);
  const [homeDate, setHomeDate] = useState<string | null>(null);
  const [view, setView] = useState<PilotView>("home");
  const [reportingAbsence, setReportingAbsence] = useState(false);
  const [sentAbsence, setSentAbsence] = useState(false);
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

  async function updateLesson(action: PilotLessonAction) {
    const response = await fetch("/api/pilot", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(action),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    attendanceRevision.current++;
    setData((current) =>
      current.lessons.some(
        (lesson) =>
          lesson.date === action.date && lesson.id === action.sessionId,
      )
        ? result
        : current,
    );
  }

  const lessons = loading ? (
    <div className="loading" role="status">
      {tr("Loading calendar…")}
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
          updateLesson={updateLesson}
          today={data.today}
          skillCodes={data.skillCodes}
        />
      ))}
    </div>
  ) : (
    <Empty title={tr("No lessons scheduled")}>
      {data.absent
        ? tr("You have an unavailable period on this day.")
        : tr("Choose another date to see your lessons.")}
    </Empty>
  );

  return (
    <div className="pilot-app">
      <header className="pilot-header">
        <div className="pilot-wrap pilot-top">
          <div className="pilot-brand">
            <span className="pilot-logo ski-app-logo" aria-hidden="true" />
            <strong>Ski Pilot</strong>
          </div>
          <button
            type="button"
            className="pilot-account"
            aria-label={tr("Open instructor profile")}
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
        {sentAbsence && (
          <p className="notice pilot-absence-notice" role="status">
            {tr("Absence reported. The office has been notified.")}
          </p>
        )}
        {view === "home" && (
          <>
            <div className="pilot-page-heading pilot-home-heading">
              <p className="pilot-greeting">
                {tr("Hi, {name}.", { name: person.name.split(" ")[0] })}
              </p>
              <time dateTime={data.today}>
                {formatDay(
                  data.today,
                  {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                  },
                  language,
                )}
              </time>
            </div>
            <section
              className="panel pilot-schedule pilot-home-schedule"
              aria-labelledby="pilot-today-heading"
            >
              <header className="panel-header">
                <div>
                  {isToday && (
                    <time className="pilot-agenda-date" dateTime={scheduleDate}>
                      {formatDay(
                        scheduleDate,
                        { weekday: "long", day: "numeric", month: "long" },
                        language,
                      )}
                    </time>
                  )}
                  <h1 id="pilot-today-heading">
                    {isToday
                      ? tr("Today’s lessons")
                      : formatDay(
                          scheduleDate,
                          {
                            weekday: "long",
                            day: "numeric",
                            month: "long",
                          },
                          language,
                        )}
                  </h1>
                  <p>
                    {loading
                      ? tr("Resort time")
                      : workingHours(data, tr("Resort time"))}
                  </p>
                </div>
                <Button
                  size="small"
                  variant="outline"
                  className="pilot-open-timetable"
                  aria-label={tr("Full calendar")}
                  onClick={() => openTimetable(scheduleDate)}
                >
                  <span>{tr("Full calendar")}</span>
                  <CalendarDays size={19} aria-hidden />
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
              aria-label={tr("Daily teaching overview")}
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
                    hours.toLocaleString(language === "en" ? "en" : language, {
                      maximumFractionDigits: 2,
                    }) + " h",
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
                    <small>{tr(label)}</small>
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
              <h1>{tr("Calendar")}</h1>
            </div>
            <section
              className="panel pilot-schedule"
              aria-label={tr("Assigned lessons")}
            >
              <header className="panel-header">
                <div>
                  <h2>
                    {formatDay(
                      date,
                      {
                        weekday: "long",
                        day: "numeric",
                        month: "long",
                      },
                      language,
                    )}
                  </h2>
                  <p>
                    {loading
                      ? tr("Resort time")
                      : workingHours(data, tr("Resort time"))}
                  </p>
                </div>
                <div className="heading-actions">
                  <Button
                    size="icon"
                    variant="outline"
                    aria-label={tr("Previous day")}
                    onClick={() => setDate(shiftDate(date, -1))}
                  >
                    <ChevronLeft size={17} aria-hidden />
                  </Button>
                  <Button
                    size="small"
                    variant="outline"
                    onClick={() => setDate(data.today)}
                  >
                    {tr("Today")}
                  </Button>
                  <Button
                    size="icon"
                    variant="outline"
                    aria-label={tr("Next day")}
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
              <h1>{tr("Chats")}</h1>
            </div>
            <div className={cn("pilot-inbox", current && "has-thread")}>
              <section
                className="panel pilot-conversations"
                aria-label={tr("Student conversations")}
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
                        <small>{t.at ? t.preview : tr(t.preview)}</small>
                      </span>
                      <ChevronRight size={16} aria-hidden />
                    </button>
                  ))
                ) : (
                  <Empty title={tr("No current conversations")} />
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
                    <ArrowLeft size={18} aria-hidden /> {tr("All chats")}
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
                  <Empty title={tr("Select a conversation")}>
                    {tr(
                      "Choose a booking to message a student or open the meet-up map.",
                    )}
                  </Empty>
                </section>
              )}
            </div>
          </>
        )}
        {view === "profile" && (
          <>
            <div className="pilot-page-heading">
              <h1>{tr("Profile")}</h1>
            </div>
            <section className="panel pilot-profile">
              <div className="pilot-profile-identity">
                <Avatar name={person.name} color={person.color} size="large" />
                <div>
                  <h2>{person.name}</h2>
                  <p>{tr("Instructor")}</p>
                </div>
              </div>
              <dl className="pilot-profile-info">
                <div>
                  <MountainSnow size={20} aria-hidden />
                  <div>
                    <dt>{tr("Ski school")}</dt>
                    <dd>{data.school}</dd>
                  </div>
                </div>
              </dl>
              <div className="pilot-profile-absence">
                <Button
                  variant="outline"
                  onClick={() => {
                    setSentAbsence(false);
                    setReportingAbsence(true);
                  }}
                >
                  <CalendarX2 size={17} aria-hidden /> {tr("Report my absence")}
                </Button>
                {data.absenceReports.length > 0 && (
                  <ul>
                    {data.absenceReports.slice(0, 5).map((report) => (
                      <li key={report.id}>
                        <strong>
                          {formatDay(
                            report.date,
                            {
                              weekday: "short",
                              month: "short",
                              day: "numeric",
                            },
                            language,
                          )}
                        </strong>
                        <span>
                          {clock(report.start)}–{clock(report.end)}
                        </span>
                        <small>{tr("Office notified")}</small>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="pilot-profile-language">
                <LanguagePicker />
                <SignOut />
              </div>
            </section>
            <section className="panel pilot-profile">
              <TeachingProfileForm
                profile={data.profile}
                choices={data.choices}
                onSaved={(profile) =>
                  setData((current) => ({
                    ...current,
                    profile,
                    instructor: {
                      ...current.instructor,
                      specializations: profile.specializations,
                    },
                  }))
                }
              />
            </section>
          </>
        )}
      </main>
      {reportingAbsence && (
        <PilotAbsenceReport
          day={scheduleDate}
          today={data.today}
          onClose={() => setReportingAbsence(false)}
          onReport={(report) => {
            attendanceRevision.current++;
            setData((current) => ({
              ...current,
              absent: current.absent || loaded === report.date,
              absenceReports: [
                report,
                ...current.absenceReports.filter(
                  (item) => item.id !== report.id,
                ),
              ],
            }));
            setReportingAbsence(false);
            setSentAbsence(true);
          }}
        />
      )}
      <nav className="pilot-nav" aria-label={tr("Instructor workspace")}>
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
            <span>{tr(label)}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

function workingHours(data: PilotData, resortTime: string) {
  return data.working
    ? clock(data.working.start) +
        "–" +
        clock(data.working.end) +
        " · " +
        resortTime
    : resortTime;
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
  const { language } = useUi();
  const mondayOffset = (new Date(date + "T12:00:00Z").getUTCDay() + 6) % 7;
  return (
    <div className="pilot-week">
      {Array.from({ length: 7 }, (_, index) =>
        shiftDate(date, index - mondayOffset),
      ).map((day) => (
        <button
          type="button"
          key={day}
          aria-label={formatDay(
            day,
            {
              weekday: "long",
              day: "numeric",
              month: "long",
            },
            language,
          )}
          aria-current={day === today ? "date" : undefined}
          aria-pressed={day === date}
          className={day === date ? "selected" : ""}
          onClick={() => openDay(day)}
        >
          <span>{formatDay(day, { weekday: "short" }, language)}</span>
          <strong>{formatDay(day, { day: "numeric" }, language)}</strong>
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
  updateLesson,
  today,
  skillCodes,
}: {
  lesson: PilotLesson;
  today: string;
  skillCodes: string[];
  updateLesson: (action: PilotLessonAction) => Promise<void>;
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
  const { tr } = useUi();
  const [pending, setPending] = useState<string | null>(null);
  const [attendanceError, setAttendanceError] = useState("");
  const session = {
    sessionId: lesson.id,
    date: lesson.date,
    start: lesson.start,
  };
  async function record(key: string, operation: () => Promise<void>) {
    setPending(key);
    setAttendanceError("");
    try {
      await operation();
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
  const people = lesson.parties.flatMap((p) => p.people);
  const total = people.length;
  const absent = people.filter((person) => person.absent).length;
  const messageButton = (id: string) => (
    <Button
      size="small"
      variant="outline"
      className="pilot-message"
      onClick={() => message(id)}
    >
      <MessageCircle size={16} aria-hidden /> {tr("Message")}
    </Button>
  );
  return (
    <article className="pilot-lesson">
      <div
        className={cn(
          "pilot-lesson-card",
          lesson.group && "course",
          absent > 0 && "has-absence",
        )}
      >
        <button
          className="pilot-lesson-button"
          onClick={toggle}
          aria-expanded={open}
        >
          <span className="pilot-start">
            <strong>{clock(lesson.start)}</strong>
            <span>{clock(lesson.start + lesson.duration)}</span>
          </span>
          <span
            className={cn(
              "tile-icon pilot-lesson-icon",
              lesson.group ? "green" : "blue",
            )}
          >
            {lesson.group ? <Users size={17} /> : <Snowflake size={17} />}
          </span>
          <span className="pilot-lesson-text">
            <strong>
              {lesson.requested ? "★ " : ""}
              {tr(lesson.title)}
            </strong>
            <small>
              <MapPin size={13} /> {lesson.location} · {total}{" "}
              {total === 1 ? tr("participant") : tr("participants")}
            </small>
          </span>
          <span className="pilot-lesson-status">
            <Badge value={lesson.status} />
            {absent > 0 && (
              <span className="pilot-absent-label">
                <UserX size={13} aria-hidden />
                {total === 1
                  ? tr("Absent")
                  : absent === total
                    ? tr("All absent")
                    : tr("{count} of {total} absent", { count: absent, total })}
              </span>
            )}
          </span>
          <ChevronDown className="pilot-lesson-arrow" size={17} aria-hidden />
        </button>
        {open && (
          <div className="pilot-lesson-detail">
            {lesson.requested && <p>★ {tr("Asked for you")}</p>}
            <p>
              <MapPin size={16} /> {lesson.meetingPoint}
            </p>
            <div className="pilot-lesson-actions">
              {!lesson.delivered && lesson.canDeliver && (
                <Button
                  size="small"
                  disabled={pending !== null}
                  onClick={() =>
                    void record("deliver", () =>
                      updateLesson({ ...session, action: "deliver" }),
                    )
                  }
                >
                  <Check size={16} aria-hidden /> {tr("Mark lesson delivered")}
                </Button>
              )}
              {lesson.parties.length === 1 &&
                messageButton(lesson.parties[0].id)}
              {!lesson.group &&
                !lesson.package &&
                lesson.status !== "Completed" &&
                lesson.date === today && (
                  <Button
                    size="small"
                    variant="outline"
                    disabled={pending !== null}
                    onClick={() =>
                      void record("extend", () =>
                        updateLesson({
                          ...session,
                          action: "extend",
                          duration: lesson.duration,
                        }),
                      )
                    }
                  >
                    <ClockPlus size={16} aria-hidden />{" "}
                    {tr("Add 15 min · no extra charge")}
                  </Button>
                )}
            </div>
            {lesson.parties.map((p) => (
              <div className="pilot-roster" key={p.id}>
                {/* A guest booked alone is already named in the row below. */}
                {(lesson.parties.length > 1 ||
                  p.checkedIn ||
                  p.people.length > 1 ||
                  p.people[0]?.name !== p.customer) && (
                  <div className="pilot-roster-contact">
                    <strong>
                      {p.customer}{" "}
                      {p.checkedIn && <small>{tr("Checked in")}</small>}
                    </strong>
                    {lesson.parties.length > 1 && messageButton(p.id)}
                  </div>
                )}
                {p.people.map((person) => (
                  <div
                    key={person.id}
                    className={cn(
                      "pilot-attendance-row",
                      person.absent && "absent",
                    )}
                  >
                    <span className="pilot-attendee">
                      <strong>{person.name}</strong>
                      <small>
                        {person.age} · {tr(person.level)} ·{" "}
                        {tr(languageNames[person.language])}
                      </small>
                      {person.absent && (
                        <span className="pilot-absent-label">
                          <UserX size={13} aria-hidden /> {tr("Absent")}
                        </span>
                      )}
                    </span>
                    <div className="pilot-attendee-actions">
                      {skillCodes.length > 0 && (
                        <select
                          aria-label={tr("Skill code for {name}", {
                            name: person.name,
                          })}
                          value={person.skillCode ?? ""}
                          disabled={pending !== null}
                          onChange={(e) => {
                            const skillCode = e.target.value;
                            void record(person.id, () =>
                              updateLesson({
                                ...session,
                                action: "skill",
                                reservationId: p.id,
                                participantId: person.id,
                                skillCode,
                              }),
                            );
                          }}
                        >
                          <option value="">{tr("Skill code")}</option>
                          {person.skillCode &&
                            !skillCodes.includes(person.skillCode) && (
                              <option>{person.skillCode}</option>
                            )}
                          {skillCodes.map((code) => (
                            <option key={code}>{code}</option>
                          ))}
                        </select>
                      )}
                      <Button
                        size="small"
                        variant="outline"
                        aria-label={tr(
                          person.absent
                            ? "Clear absence for {name}"
                            : "Mark absent for {name}",
                          { name: person.name },
                        )}
                        disabled={pending !== null}
                        onClick={() =>
                          void record(person.id, () =>
                            markAbsence(
                              lesson,
                              p.id,
                              person.id,
                              !person.absent,
                            ),
                          )
                        }
                      >
                        {pending === person.id
                          ? tr("Saving…")
                          : person.absent
                            ? tr("Clear absence")
                            : tr("Mark absent")}
                      </Button>
                    </div>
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
