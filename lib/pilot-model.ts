import {
  active,
  bookingContact,
  allocation,
  lessonName,
  paymentInfo,
  participantId,
  privateSessions,
  type Reservation,
  romeDate,
  shiftDate,
  type Person,
  type Snapshot,
  isPaidBlock,
  lessonTypes,
  qualifications,
  type Instructor,
  type LessonType,
} from "./model";
import { assignmentQueue } from "./auto-assign";
import { isAwaitingCheckout, lessonUTC, type Message } from "./office-model";
import { conflict, courseLesson, schedulingUpdate, requireRule } from "./rules";
import { queueBooking } from "./communications";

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
  /** The guest asked for this instructor by name. */
  requested?: boolean;
  location: string;
  status: string;
  delivered: boolean;
  canDeliver: boolean;
  package?: boolean;
  discipline: string;
  group: boolean;
  parties: {
    id: string;
    customer: string;
    checkedIn: boolean;
    people: PilotParticipant[];
  }[];
};
type PilotParticipant = Pick<
  Person,
  "name" | "age" | "level" | "language" | "skillCode"
> & {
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
    : privateSessions(r).find((slot) => slot.id === input.sessionId);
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

export type PilotLessonAction = {
  sessionId: string;
  date: string;
  start: number;
} & (
  | { action: "deliver" }
  | { action: "extend"; duration: number }
  | {
      action: "skill";
      reservationId: string;
      participantId: string;
      skillCode: string;
    }
);

export function updatePilotLesson(
  s: Snapshot,
  instructorId: string,
  input: PilotLessonAction,
) {
  const instructor = s.instructors.find(
    (i) => i.id === instructorId && i.active,
  );
  if (!instructor) return null;
  const privateLesson = s.reservations.find(
    (r) =>
      !r.courseId &&
      assigned(s, r, instructorId) &&
      privateSessions(r).some((slot) => slot.id === input.sessionId),
  );
  const course = s.courses.find(
    (c) =>
      c.instructorId === instructorId &&
      c.published &&
      c.sessions.some((slot) => slot.id === input.sessionId),
  );
  const slot = (
    privateLesson ? privateSessions(privateLesson) : course?.sessions
  )?.find((item) => item.id === input.sessionId);
  if (!slot || slot.date !== input.date || slot.start !== input.start)
    return null;

  if (input.action === "skill") {
    const reservation = s.reservations.find(
      (r) =>
        r.id === input.reservationId &&
        assigned(s, r, instructorId) &&
        (r.id === privateLesson?.id || (course && r.courseId === course.id)),
    );
    const person = reservation?.participants.find(
      (_, index) => participantId(reservation, index) === input.participantId,
    );
    if (!reservation || !person) return null;
    requireRule(
      !input.skillCode || s.settings.skillCodes?.includes(input.skillCode),
      "Choose a school skill code.",
    );
    person.skillCode = input.skillCode || undefined;
    const customer = s.customers.find((c) => c.id === reservation.customerId);
    const family = customer?.family.filter(
      (member) => member.name === person.name && member.age === person.age,
    );
    if (family?.length === 1) family[0].skillCode = person.skillCode;
    else if (
      customer &&
      customer.name === person.name &&
      reservation.participants.filter((item) => item.name === person.name)
        .length === 1
    ) {
      customer.skillCode = person.skillCode;
    }
  } else {
    const delivered = (s.office.deliveries ??= []).find(
      (item) =>
        item.sessionId === input.sessionId &&
        item.date === input.date &&
        item.start === input.start,
    );
    if (input.action === "deliver") {
      requireRule(
        s.demo
          ? input.date <= s.settings.demoDate
          : Date.now() >=
              lessonUTC(slot.date, slot.start) + slot.duration * 60000,
        "Complete the lesson before marking it delivered.",
      );
      if (!delivered) {
        s.office.deliveries.push({
          sessionId: input.sessionId,
          instructorId,
          date: slot.date,
          start: slot.start,
          duration: slot.duration,
          rate: instructor.hourlyRate ?? 0,
          recordedAt: new Date().toISOString(),
        });
        if (
          privateLesson &&
          privateSessions(privateLesson).every((slot) =>
            s.office.deliveries!.some(
              (item) =>
                item.sessionId === slot.id &&
                item.instructorId === instructorId &&
                item.date === slot.date &&
                item.start === slot.start,
            ),
          )
        ) {
          privateLesson.status = "Completed";
        }
      }
    } else {
      requireRule(
        privateLesson &&
          (privateLesson.packageDays ?? 1) === 1 &&
          !delivered &&
          privateLesson.duration === input.duration,
        "This lesson has changed. Refresh the calendar.",
      );
      requireRule(
        input.date === (s.demo ? s.settings.demoDate : romeDate()) &&
          slot.duration < 480,
        "Only today’s private lessons can be extended.",
      );
      Object.assign(
        privateLesson,
        schedulingUpdate(s, privateLesson, {
          instructorId,
          date: slot.date,
          start: slot.start,
          duration: slot.duration + 15,
        }),
      );
      queueBooking(s, privateLesson, true);
    }
  }
  return pilotSchedule(s, instructorId, input.date);
}

export type PilotData = {
  absenceReports: Pick<
    import("./office-model").InstructorAbsenceReport,
    "id" | "date" | "start" | "end"
  >[];
  skillCodes: string[];
  instructor: { name: string; color: number; specializations: string };
  profile: TeachingProfile;
  choices: ReturnType<typeof teachingChoices>;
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
  const parties = (
    rows: typeof reservations,
    sessionId: string,
    start: number,
  ) =>
    rows.map((r) => ({
      id: r.id,
      customer: bookingContact(s, r)?.name ?? "Guest",
      checkedIn:
        r.checkIns?.some(
          (item) =>
            item.sessionId === sessionId &&
            item.date === date &&
            item.start === start,
        ) ?? false,
      people: r.participants.map(
        ({ name, age, level, language, skillCode }, index) => {
          const id = participantId(r, index);
          return {
            id,
            name,
            age,
            level,
            language,
            skillCode,
            absent:
              r.absences?.some(
                (entry) =>
                  entry.sessionId === sessionId && entry.participantId === id,
              ) ?? false,
          };
        },
      ),
    }));
  const location = (id: string) => {
    const l = s.settings.locations.find((l) => l.id === id);
    return {
      location: l?.name ?? s.settings.name,
      meetingPoint: l?.meetingPoint ?? "School desk",
    };
  };
  const delivered = (sessionId: string, start: number) =>
    (s.office.deliveries ?? []).some(
      (item) =>
        item.sessionId === sessionId &&
        item.date === date &&
        item.start === start,
    );
  const canDeliver = (date: string, start: number, duration: number) =>
    s.demo
      ? date <= today
      : Date.now() >= lessonUTC(date, start) + duration * 60000;
  const lessons: PilotLesson[] = [
    ...reservations
      .filter((r) => !r.courseId && r.date <= date)
      .flatMap((r) =>
        privateSessions(r)
          .filter((slot) => slot.date === date)
          .map((slot) => ({
            ...slot,
            title: lessonName(s, r),
            status: delivered(slot.id, slot.start) ? "Completed" : r.status,
            delivered: delivered(slot.id, slot.start),
            canDeliver: canDeliver(date, slot.start, slot.duration),
            discipline: r.discipline,
            ...location(r.locationId),
            group: false,
            package: (r.packageDays ?? 1) > 1,
            requested: r.requested,
            parties: parties([r], slot.id, slot.start),
          })),
      ),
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
            status: delivered(slot.id, slot.start)
              ? "Completed"
              : "Group course",
            delivered: delivered(slot.id, slot.start),
            canDeliver: canDeliver(date, slot.start, slot.duration),
            discipline: c.discipline,
            ...location(c.locationId),
            group: true,
            parties: parties(
              reservations.filter((r) => r.courseId === c.id),
              slot.id,
              slot.start,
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
    absenceReports: (s.office.instructorAbsenceReports ?? [])
      .filter(
        (item) =>
          item.instructorId === instructorId &&
          item.date >= today &&
          instructor.blocks.some((block) => block.id === item.id),
      )
      .map(({ id, date, start, end }) => ({ id, date, start, end })),
    skillCodes: s.settings.skillCodes ?? [],
    instructor: {
      name: instructor.name,
      color: instructor.color,
      specializations: instructor.specializations,
    },
    profile: teachingProfile(instructor),
    choices: teachingChoices(s),
    school: s.settings.name,
    today,
    lessons: lessons.sort((a, b) => a.start - b.start),
    threads,
    working: shift ? { start: shift.start, end: shift.end } : null,
    absent: instructor.blocks.some((b) => b.date === date && !isPaidBlock(b)),
  };
}

/** The parts of an instructor that decide which lessons auto-assign gives them. */
export type TeachingProfile = Pick<
  Instructor,
  | "disciplines"
  | "languages"
  | "qualifications"
  | "ageGroups"
  | "levels"
  | "locations"
  | "specializations"
> & { lessonTypes: LessonType[]; preferredLessonIds: string[] };

export function teachingProfile(i: Instructor): TeachingProfile {
  return {
    disciplines: i.disciplines,
    languages: i.languages,
    qualifications: i.qualifications,
    ageGroups: i.ageGroups,
    levels: i.levels,
    locations: i.locations,
    specializations: i.specializations,
    lessonTypes: i.lessonTypes?.length ? i.lessonTypes : [...lessonTypes],
    preferredLessonIds: i.preferredLessonIds ?? [],
  };
}

/** Choices the profile form offers: this school's areas and lessons. */
export function teachingChoices(s: Snapshot) {
  return {
    locations: s.settings.locations.map(({ id, name }) => ({ id, name })),
    lessons: [
      ...s.products.map(({ id, name }) => ({ id, name, group: false })),
      ...s.courses
        .filter((c) => c.published)
        .map(({ id, name }) => ({ id, name, group: true })),
    ],
  };
}

/**
 * An instructor updates their own teaching profile. Lessons they can no
 * longer teach stay in their calendar until the office reassigns them, and
 * the office is told how many there are.
 */
export function updateTeachingProfile(
  s: Snapshot,
  instructorId: string,
  input: TeachingProfile,
) {
  const i = s.instructors.find((x) => x.id === instructorId && x.active);
  requireRule(i, "Your instructor account is inactive.");
  const areas = new Set(s.settings.locations.map((l) => l.id));
  requireRule(
    input.locations.every((id) => areas.has(id)),
    "Choose areas of this school.",
  );
  const lessons = new Set(
    teachingChoices(s).lessons.map((lesson) => lesson.id),
  );
  Object.assign(i, {
    ...input,
    qualifications: input.qualifications.filter((q) =>
      qualifications.includes(q),
    ),
    preferredLessonIds: input.preferredLessonIds.filter((id) =>
      lessons.has(id),
    ),
    lessonTypes:
      input.lessonTypes.length === lessonTypes.length
        ? undefined
        : input.lessonTypes,
  });
  const today = s.demo ? s.settings.demoDate : romeDate();
  const toCover =
    assignmentQueue(s, today).reservations.filter(
      (r) => r.instructorId === i.id,
    ).length +
    s.courses.filter(
      (c) =>
        c.published &&
        c.instructorId === i.id &&
        c.sessions.some((slot) => slot.date >= today) &&
        c.sessions.some((slot) => conflict(s, i, courseLesson(c, slot))),
    ).length;
  s.activity.unshift({
    id: crypto.randomUUID(),
    title: "Instructor updated their teaching profile",
    detail:
      i.name +
      (toCover
        ? " · " + toCover + " upcoming lessons need another instructor"
        : ""),
    at: new Date().toISOString(),
  });
  return { profile: teachingProfile(i), toCover };
}
