import {
  active,
  bookingContact,
  allocation,
  lessonName,
  paymentInfo,
  participantId,
  type Reservation,
  romeDate,
  shiftDate,
  type Person,
  type Snapshot,
} from "./model";
import { isAwaitingCheckout, type Message } from "./office-model";

export type ChatItem = Pick<Message, "id" | "from" | "text" | "at">;
export type PilotThread = {
  id: string;
  student: string;
  preview: string;
  at?: string;
};
export type PilotLesson = {
  id: string;
  title: string;
  date: string;
  start: number;
  duration: number;
  meetingPoint: string;
  location: string;
  status: string;
  discipline: string;
  group: boolean;
  parties: { id: string; customer: string; people: PilotParticipant[] }[];
};
type PilotParticipant = Pick<Person, "name" | "age" | "level" | "language"> & {
  id: string;
  absent: boolean;
};

function assigned(s: Snapshot, r: Reservation, instructorId: string) {
  return (
    active(r) &&
    !isAwaitingCheckout(s, r.id) &&
    allocation(s, r) === instructorId &&
    (r.status !== "Pending" || paymentInfo(s, r).paid > 0)
  );
}

export function setPilotAbsence(
  s: Snapshot,
  instructorId: string,
  input: {
    reservationId: string;
    sessionId: string;
    participantId: string;
    date: string;
    start: number;
    absent: boolean;
  },
) {
  if (!s.instructors.some((i) => i.id === instructorId && i.active))
    return null;
  const r = s.reservations.find((r) => r.id === input.reservationId);
  if (!r || !assigned(s, r, instructorId)) return null;
  const session = r.courseId
    ? s.courses
        .find((c) => c.id === r.courseId && c.published)
        ?.sessions.find((slot) => slot.id === input.sessionId)
    : r.id === input.sessionId
      ? r
      : undefined;
  if (
    !session ||
    session.date !== input.date ||
    session.start !== input.start ||
    !r.participants.some(
      (_, index) => participantId(r, index) === input.participantId,
    )
  )
    return null;
  r.absences = (r.absences ?? []).filter(
    (entry) =>
      entry.sessionId !== input.sessionId ||
      entry.participantId !== input.participantId,
  );
  if (input.absent)
    r.absences.push({
      sessionId: input.sessionId,
      participantId: input.participantId,
    });
  return { absent: input.absent };
}

export type PilotData = {
  instructor: { name: string; color: number; specializations: string };
  school: string;
  today: string;
  lessons: PilotLesson[];
  threads: PilotThread[];
  working: { start: number; end: number } | null;
  absent: boolean;
};

export function pilotSchedule(
  s: Snapshot,
  instructorId: string,
  date: string,
): PilotData | null {
  const instructor = s.instructors.find(
    (i) => i.id === instructorId && i.active,
  );
  if (!instructor) return null;
  const today = s.demo ? s.settings.demoDate : romeDate();
  const reservations = s.reservations.filter((r) =>
    assigned(s, r, instructorId),
  );
  const parties = (rows: typeof reservations, sessionId: string) =>
    rows.map((r) => ({
      id: r.id,
      customer: bookingContact(s, r)?.name ?? "Guest",
      people: r.participants.map(({ name, age, level, language }, index) => {
        const id = participantId(r, index);
        return {
          id,
          name,
          age,
          level,
          language,
          absent:
            r.absences?.some(
              (entry) =>
                entry.sessionId === sessionId && entry.participantId === id,
            ) ?? false,
        };
      }),
    }));
  const location = (id: string) => {
    const l = s.settings.locations.find((l) => l.id === id);
    return {
      location: l?.name ?? s.settings.name,
      meetingPoint: l?.meetingPoint ?? "School desk",
    };
  };
  const lessons: PilotLesson[] = [
    ...reservations
      .filter((r) => !r.courseId && r.date === date)
      .map((r) => ({
        id: r.id,
        title: lessonName(s, r),
        date,
        start: r.start,
        duration: r.duration,
        status: r.status,
        discipline: r.discipline,
        ...location(r.locationId),
        group: false,
        parties: parties([r], r.id),
      })),
    ...s.courses
      .filter((c) => c.instructorId === instructorId && c.published)
      .flatMap((c) =>
        c.sessions
          .filter((slot) => slot.date === date)
          .map((slot) => ({
            id: slot.id,
            title: c.name,
            date,
            start: slot.start,
            duration: slot.duration,
            status: "Group course",
            discipline: c.discipline,
            ...location(c.locationId),
            group: true,
            parties: parties(
              reservations.filter((r) => r.courseId === c.id),
              slot.id,
            ),
          })),
      ),
  ];
  const recent = new Map<string, Message>();
  for (const m of s.office.messages)
    if (m.instructorId === instructorId) recent.set(m.reservationId, m);
  const threads = reservations
    .filter(
      (r) =>
        r.date >= shiftDate(today, -14) ||
        s.courses.some(
          (c) =>
            c.id === r.courseId &&
            c.sessions.at(-1)!.date >= shiftDate(today, -14),
        ),
    )
    .map((r) => {
      const item = recent.get(r.id);
      return {
        id: r.id,
        student: bookingContact(s, r)?.name ?? "Guest",
        preview: item?.text ?? lessonName(s, r),
        at: item?.at,
      };
    })
    .sort((a, b) => (b.at ?? "").localeCompare(a.at ?? ""));
  const shift = instructor.shifts.find(
    (x) => x.weekday === new Date(date + "T12:00:00Z").getUTCDay(),
  );
  return {
    instructor: {
      name: instructor.name,
      color: instructor.color,
      specializations: instructor.specializations,
    },
    school: s.settings.name,
    today,
    lessons: lessons.sort((a, b) => a.start - b.start),
    threads,
    working: shift ? { start: shift.start, end: shift.end } : null,
    absent: instructor.blocks.some((b) => b.date === date),
  };
}
