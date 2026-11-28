import assert from "node:assert/strict";
import { test } from "node:test";
import {
  findMeetup,
  meetupState,
  shareMeetup,
  stopMeetup,
} from "../lib/meetup";
import {
  lessonUTC,
  MEETUP_EXPIRY_MS,
  pruneMeetupLocations,
  upgradeSnapshot,
} from "../lib/office-model";
import { seed } from "../lib/seed";

const coordinates = { lat: 45.123456, lng: 12.234567, accuracy: 12.5 };
const minute = 60_000;

function setup() {
  const s = seed();
  const [one, two] = s.instructors.filter((instructor) => instructor.active);
  const reservation = s.reservations.find((r) => !r.courseId)!;
  reservation.status = "Confirmed";
  reservation.instructorId = one.id;
  const student = findMeetup(s, { token: reservation.voucher })!;
  const instructor = findMeetup(s, {
    reservationId: reservation.id,
    instructorId: one.id,
  })!;
  const start = lessonUTC(reservation.date, reservation.start);
  return { s, reservation, one, two, student, instructor, start };
}

test("real meet-ups share only during the lesson window and expire without updates", () => {
  const { s, reservation, student, instructor, start } = setup();
  s.demo = false;
  const opens = start - 60 * minute;
  const closes = start + (reservation.duration + 30) * minute;
  assert.equal(
    meetupState(s, student, opens - 1).opensAt,
    new Date(opens).toISOString(),
  );
  assert.throws(
    () => shareMeetup(s, student, "student-lease", coordinates, opens - 1),
    /closed/,
  );
  shareMeetup(s, student, "student-lease", coordinates, opens);
  assert.deepEqual(meetupState(s, instructor, opens).other, {
    lat: 45.12346,
    lng: 12.23457,
    accuracy: 13,
    updatedAt: opens,
  });
  assert.equal(
    meetupState(s, instructor, opens + MEETUP_EXPIRY_MS).other,
    null,
  );
  pruneMeetupLocations(s, opens + MEETUP_EXPIRY_MS);
  assert.deepEqual(s.office.meetupLocations, []);
  assert.equal(meetupState(s, student, closes).available, true);
  assert.equal(meetupState(s, student, closes + 1).available, false);
});

test("demo ignores submitted coordinates and reassignment removes both sides' pins", () => {
  const { s, reservation, student, instructor, one, two } = setup();
  shareMeetup(s, student, "old-lease", coordinates);
  shareMeetup(s, student, "new-lease", coordinates);
  shareMeetup(s, instructor, "instructor-lease");
  assert.equal(s.office.meetupLocations.length, 2);
  assert.notEqual(meetupState(s, instructor).other?.lat, coordinates.lat);
  assert.ok(stopMeetup(s, student, "old-lease").own);
  reservation.instructorId = two.id;
  assert.equal(
    findMeetup(s, { reservationId: reservation.id, instructorId: one.id }),
    null,
  );
  const replacement = findMeetup(s, {
    reservationId: reservation.id,
    instructorId: two.id,
  })!;
  assert.equal(meetupState(s, replacement).other, null);
  pruneMeetupLocations(s);
  assert.deepEqual(s.office.meetupLocations, []);
});

test("pre-map snapshots can still be read", () => {
  const s = seed();
  Reflect.deleteProperty(s.office, "meetupLocations");
  assert.deepEqual(upgradeSnapshot(s).office.meetupLocations, []);
});
