import {
  active,
  allocation,
  privateSessions,
  type Reservation,
  type Snapshot,
} from "./model";
import {
  MEETUP_EXPIRY_MS,
  isAwaitingCheckout,
  lessonUTC,
  type MeetupLocation,
  type MeetupSide,
} from "./office-model";
import { requireRule } from "./rules";

export type MeetupPoint = Pick<
  MeetupLocation,
  "lat" | "lng" | "accuracy" | "updatedAt"
>;
export type MeetupState = {
  instructorId: string;
  instructorName: string;
  available: boolean;
  demo: boolean;
  opensAt: string | null;
  own: MeetupPoint | null;
  other: MeetupPoint | null;
};

type Pair = {
  reservation: Reservation;
  instructorId: string;
  instructorName: string;
  side: MeetupSide;
};
const demoPositions: Record<
  MeetupSide,
  { lat: number; lng: number; accuracy: number }
> = {
  instructor: { lat: 46.57942, lng: 11.67492, accuracy: 12 },
  student: { lat: 46.5778, lng: 11.67576, accuracy: 18 },
};
const minute = 60_000;

export function findMeetup(
  s: Snapshot,
  access: { token: string } | { reservationId: string; instructorId: string },
): Pair | null {
  const isGuest = "token" in access;
  const r = s.reservations.find((r) =>
    isGuest ? r.voucher === access.token : r.id === access.reservationId,
  );
  if (
    !r ||
    !active(r) ||
    r.status === "Completed" ||
    isAwaitingCheckout(s, r.id)
  )
    return null;
  const instructorId = allocation(s, r);
  const instructor = s.instructors.find(
    (i) => i.id === instructorId && i.active,
  );
  if (!instructor) return null;
  if (!isGuest && access.instructorId !== instructor.id) return null;
  return {
    reservation: r,
    instructorId: instructor.id,
    instructorName: instructor.name,
    side: isGuest ? "student" : "instructor",
  };
}

function windowFor(s: Snapshot, r: Reservation, now: number) {
  if (s.demo) return { available: true, opensAt: null };
  const sessions =
    s.courses.find((c) => c.id === r.courseId)?.sessions ?? privateSessions(r);
  const sessionsWithTimes = sessions
    .map((session) => {
      const start = lessonUTC(session.date, session.start);
      return {
        opens: start - 60 * minute,
        closes: start + (session.duration + 30) * minute,
      };
    })
    .sort((a, b) => a.opens - b.opens);
  const available = sessionsWithTimes.some(
    (slot) => now >= slot.opens && now <= slot.closes,
  );
  const next = available
    ? null
    : sessionsWithTimes.find((slot) => slot.opens > now);
  return {
    available,
    opensAt: next ? new Date(next.opens).toISOString() : null,
  };
}

export function meetupState(
  s: Snapshot,
  pair: Pair,
  now = Date.now(),
): MeetupState {
  const window = windowFor(s, pair.reservation, now);
  const points = window.available
    ? s.office.meetupLocations.filter(
        (p) =>
          p.reservationId === pair.reservation.id &&
          p.instructorId === pair.instructorId &&
          now - p.updatedAt < MEETUP_EXPIRY_MS,
      )
    : [];
  function point(side: MeetupSide): MeetupPoint | null {
    const latest = points.find((p) => p.side === side);
    if (!latest) return null;
    const { lat, lng, accuracy, updatedAt } = latest;
    return { lat, lng, accuracy, updatedAt };
  }
  return {
    ...window,
    instructorId: pair.instructorId,
    instructorName: pair.instructorName,
    demo: s.demo,
    own: point(pair.side),
    other: point(pair.side === "instructor" ? "student" : "instructor"),
  };
}

export function shareMeetup(
  s: Snapshot,
  pair: Pair,
  shareId: string,
  point?: Pick<MeetupPoint, "lat" | "lng" | "accuracy">,
  now = Date.now(),
) {
  requireRule(
    windowFor(s, pair.reservation, now).available,
    "Location sharing is closed for this lesson.",
  );
  const position = s.demo ? demoPositions[pair.side] : point;
  requireRule(position, "Your browser has not provided a location.");
  const lat = Math.round(position.lat * 100000) / 100000;
  const lng = Math.round(position.lng * 100000) / 100000;
  const accuracy = Math.ceil(position.accuracy);
  const same = (p: MeetupLocation) =>
    p.reservationId === pair.reservation.id &&
    p.instructorId === pair.instructorId &&
    p.side === pair.side;
  const existing = s.office.meetupLocations.find(same);
  // Multiple refreshes from the same device can overlap on an unreliable connection.
  if (existing?.shareId === shareId && now - existing.updatedAt < 3000)
    return meetupState(s, pair, now);
  s.office.meetupLocations = s.office.meetupLocations.filter((p) => !same(p));
  s.office.meetupLocations.push({
    reservationId: pair.reservation.id,
    instructorId: pair.instructorId,
    side: pair.side,
    shareId,
    lat,
    lng,
    accuracy,
    updatedAt: now,
  });
  return meetupState(s, pair, now);
}

export function stopMeetup(s: Snapshot, pair: Pair, shareId: string) {
  s.office.meetupLocations = s.office.meetupLocations.filter(
    (p) =>
      !(
        p.reservationId === pair.reservation.id &&
        p.instructorId === pair.instructorId &&
        p.side === pair.side &&
        p.shareId === shareId
      ),
  );
  return meetupState(s, pair);
}
