import { test } from "node:test";
import assert from "node:assert/strict";
import { seed } from "../lib/seed";
import { applyMutation } from "../lib/mutations";
import {
  assignmentQueue,
  planAssignments,
  type AssignmentPlan,
} from "../lib/auto-assign";
import { conflict, overlaps, recommendations, windowOf } from "../lib/rules";
import type { Assignment, Reservation, Snapshot } from "../lib/model";

const DAY = "2027-01-21";
/** The demo school with an empty queue and a template for new requests. */
function quietSchool() {
  const s = seed(true);
  const template = s.reservations.find(
    (r) => !r.courseId && !r.instructorId && r.status !== "Cancelled",
  )!;
  s.reservations = s.reservations.filter((r) => r.instructorId || r.courseId);
  const request = (n: number, change: Partial<Reservation> = {}) => {
    const r: Reservation = {
      ...structuredClone(template),
      id: "PS-9" + String(n).padStart(3, "0"),
      voucher: "auto-" + n,
      customerId: s.customers[n % s.customers.length].id,
      date: DAY,
      start: 600,
      duration: 120,
      preferredInstructorId: null,
      createdAt: "2027-01-01T10:" + String(n).padStart(2, "0") + ":00.000Z",
      ...change,
    };
    s.reservations.push(r);
    return r;
  };
  return { s, request };
}
const plan = (s: Snapshot, extra = {}) =>
  planAssignments(s, { today: s.settings.demoDate, ...extra });
function changes({ lessons }: AssignmentPlan): Assignment[] {
  return lessons.flatMap((l) => [
    ...(l.move
      ? [
          {
            id: l.move.id,
            kind: "private" as const,
            from: l.move.from,
            instructorId: l.move.to,
          },
        ]
      : []),
    {
      id: l.id,
      kind: l.kind,
      from: l.from,
      instructorId: l.instructorId,
      ...(l.kind === "private" ? { date: l.date, start: l.start } : {}),
    },
  ]);
}

test("an overbooked hour is filled instead of being refused as a whole", () => {
  const { s, request } = quietSchool();
  const free = recommendations(s, request(0)).length;
  for (let n = 1; n < free + 4; n++) request(n);
  const result = plan(s);
  assert.ok(result.lessons.length >= free);
  assert.equal(result.lessons.length + result.unplaced.length, free + 4);
  for (const missing of result.unplaced)
    assert.ok(Object.values(missing.obstacles).some(Boolean));
  applyMutation(s, { type: "assign", items: changes(result) });
  for (const r of s.reservations)
    if (r.date === DAY && r.instructorId && !r.courseId)
      assert.equal(
        conflict(
          s,
          s.instructors.find((i) => i.id === r.instructorId)!,
          r,
        ),
        null,
      );
});

test("the plan places as many lessons as an exhaustive search", () => {
  let seedValue = 7;
  const random = (n: number) =>
    (seedValue = (seedValue * 48271) % 2147483647) % n;
  for (let round = 0; round < 60; round++) {
    const { s, request } = quietSchool();
    // Four instructors with empty diaries, so requests really compete.
    s.reservations = [];
    s.courses = [];
    const template = s.instructors.find(
      (i) => i.shifts.some((shift) => shift.weekday === 4) && i.active,
    )!;
    s.instructors = Array.from({ length: 4 }, (_, n) => ({
      ...structuredClone(template),
      id: "t" + n,
      name: "Teacher " + n,
      blocks: [],
      qualifications: s.products.map((p) => p.qualification),
      disciplines: ["Ski", "Snowboard", "Ski mountaineering"],
      locations: s.settings.locations.map((l) => l.id),
      shifts: [{ weekday: 4, start: 540, end: 960, breaks: [] }],
      languages: (["en", "it", "de", "fr"] as const).filter(
        (_, l) => l === n || random(3) === 0,
      ),
    }));
    const jobs = Array.from({ length: 9 }, (_, n) =>
      request(n, {
        start: 540 + random(10) * 30,
        duration: [60, 90, 120][random(3)],
        requiredLanguage: (["en", "it", "de", "fr", null] as const)[random(5)],
        locationId: s.settings.locations[0].id,
      }),
    );
    const options = jobs.map((r) =>
      recommendations(s, r).map(({ instructor }) => instructor.id),
    );
    let most = 0;
    const held = new Map<string, Reservation[]>(
      s.instructors.map((i) => [i.id, []]),
    );
    (function search(n: number, count: number) {
      if (count + jobs.length - n <= most) return;
      if (n === jobs.length) {
        most = count;
        return;
      }
      for (const id of options[n]) {
        const list = held.get(id)!;
        if (list.some((r) => overlaps(windowOf(r), windowOf(jobs[n]))))
          continue;
        list.push(jobs[n]);
        search(n + 1, count + 1);
        list.pop();
      }
      search(n + 1, count);
    })(0, 0);
    assert.equal(plan(s).lessons.length, most, "round " + round);
  }
});

test("a full calendar is opened up by handing one lesson to a colleague", () => {
  const { s, request } = quietSchool();
  s.reservations = [];
  s.courses = [];
  const [first, second] = s.instructors.filter((i) => i.active);
  const common = {
    blocks: [],
    disciplines: first.disciplines,
    locations: s.settings.locations.map((l) => l.id),
    qualifications: s.products.map((p) => p.qualification),
    shifts: [{ weekday: 4, start: 540, end: 960, breaks: [] }],
  };
  Object.assign(first, common, { languages: ["en", "it", "de", "fr"] });
  Object.assign(second, common, { languages: ["en", "it", "de"] });
  s.instructors = [first, second];
  const r = request(1, { discipline: first.disciplines[0] });
  r.instructorId = first.id;
  const french = request(2, {
    discipline: first.disciplines[0],
    requiredLanguage: "fr",
  });
  const result = plan(s);
  assert.equal(result.lessons[0].instructorId, first.id);
  assert.deepEqual(result.lessons[0].move, {
    id: r.id,
    from: first.id,
    to: second.id,
    date: DAY,
    start: 600,
  });
  // Never when the guest asked for that instructor.
  const kept = plan({
    ...s,
    reservations: [{ ...r, requested: true }, french],
  });
  assert.equal(kept.lessons.length, 0);
  assert.equal(kept.unplaced[0].obstacles.busy, 1);
  assert.equal(kept.unplaced[0].obstacles.language, 1);
  const [time] = kept.unplaced[0].times;
  assert.ok(time);
  const moved = plan(
    { ...s, reservations: [{ ...r, requested: true }, french] },
    { choices: { [french.id]: time } },
  );
  assert.equal(moved.lessons[0].start, time.start);

  applyMutation(s, { type: "assign", items: changes(result) });
  assert.equal(r.instructorId, second.id);
  assert.equal(french.instructorId, first.id);
  assert.throws(
    () => applyMutation(s, { type: "assign", items: changes(result) }),
    /calendar has changed/,
  );
});

test("lessons of an instructor who calls in sick join the queue", () => {
  const { s, request } = quietSchool();
  const r = request(1);
  const [match] = recommendations(s, r);
  r.instructorId = match.instructor.id;
  assert.equal(
    assignmentQueue(s, s.settings.demoDate).reservations.includes(r),
    false,
  );
  match.instructor.blocks.push({
    id: "sick",
    kind: "Absent",
    date: DAY,
    start: 0,
    end: 1440,
    reason: "Sick",
  });
  const lesson = plan(s, { ids: [r.id] }).lessons[0];
  assert.equal(lesson.from, match.instructor.id);
  assert.notEqual(lesson.instructorId, match.instructor.id);
});

test("staff choices are kept and the rest is planned around them", () => {
  const { s, request } = quietSchool();
  const a = request(1);
  request(2);
  const before = plan(s);
  const other = before.lessons.find((l) => l.id !== a.id)!.instructorId;
  const after = plan(s, { choices: { [a.id]: { instructorId: other } } });
  assert.equal(after.lessons.find((l) => l.id === a.id)!.instructorId, other);
  assert.equal(after.lessons.length, 2);
  assert.notEqual(
    after.lessons.find((l) => l.id !== a.id)!.instructorId,
    other,
  );
});

test("the same family keeps one instructor, and courses are staffed too", () => {
  const { s, request } = quietSchool();
  const customerId = s.customers[0].id;
  request(1, { customerId });
  request(2, { customerId, date: "2027-01-22" });
  const course = s.courses.find(
    (c) =>
      c.published && c.sessions.every((x) => x.date >= s.settings.demoDate),
  )!;
  course.instructorId = null;
  const result = plan(s);
  const lessons = result.lessons.filter((l) => l.kind === "private");
  assert.equal(new Set(lessons.map((l) => l.instructorId)).size, 1);
  assert.ok(result.lessons.some((l) => l.id === course.id));
  applyMutation(s, { type: "assign", items: changes(result) });
  assert.ok(course.instructorId);
});

test("an instructor's own profile decides which lessons they are given", async () => {
  const { updateTeachingProfile, teachingProfile } =
    await import("../lib/pilot-model");
  const { s, request } = quietSchool();
  const r = request(1);
  const [match] = recommendations(s, r);
  r.instructorId = match.instructor.id;
  const profile = teachingProfile(match.instructor);
  assert.deepEqual(profile.lessonTypes, ["Private", "Group"]);

  const result = updateTeachingProfile(s, match.instructor.id, {
    ...profile,
    lessonTypes: ["Group"],
    qualifications: [...profile.qualifications, "Not a real one"],
  });
  assert.ok(result.toCover >= 1);
  assert.deepEqual(match.instructor.lessonTypes, ["Group"]);
  assert.ok(!match.instructor.qualifications.includes("Not a real one"));
  assert.ok(
    recommendations(s, r).every((m) => m.instructor.id !== match.instructor.id),
  );
  const lesson = plan(s, { ids: [r.id] }).lessons[0];
  assert.equal(lesson.from, match.instructor.id);
  assert.notEqual(lesson.instructorId, match.instructor.id);

  assert.throws(
    () =>
      updateTeachingProfile(s, match.instructor.id, {
        ...profile,
        locations: ["nowhere"],
      }),
    /areas of this school/,
  );
  updateTeachingProfile(s, match.instructor.id, profile);
  assert.equal(match.instructor.lessonTypes, undefined);
});
