import { test } from "node:test";
import assert from "node:assert/strict";
import { seed } from "../lib/seed";
import { applyMutation } from "../lib/mutations";
import { travelWarnings, assignments } from "../lib/rules";
import { instructorRanking } from "../lib/ranking";
import { instructorDayStatus } from "../lib/instructor-absences";
import { weekday, type Mutation } from "../lib/model";
import { mutationSchema } from "../lib/validation";

test("a period can be blocked on chosen weekdays and removed together", () => {
  const s = seed();
  const instructor = s.instructors[24];
  instructor.blocks = [];
  applyMutation(s, {
    type: "bulk-block",
    instructorId: instructor.id,
    kind: "Unavailable",
    reason: "",
    from: "2027-02-01",
    to: "2027-02-14",
    weekdays: [1, 2, 3, 4, 5],
    start: 540,
    end: 990,
  });
  assert.equal(instructor.blocks.length, 10);
  assert.ok(instructor.blocks.every((b) => ![0, 6].includes(weekday(b.date))));
  // Blocking again adds nothing on top of existing blocks.
  assert.throws(
    () =>
      applyMutation(s, {
        type: "bulk-block",
        instructorId: instructor.id,
        kind: "Absent",
        reason: "",
        from: "2027-02-01",
        to: "2027-02-05",
        weekdays: [1, 2, 3, 4, 5],
        start: 600,
        end: 700,
      }),
    /free to block/,
  );
  applyMutation(s, {
    type: "remove-blocks",
    instructorId: instructor.id,
    ids: instructor.blocks.slice(0, 4).map((b) => b.id),
  });
  assert.equal(instructor.blocks.length, 6);
});

test("blocks move between instructors but never onto a lesson", () => {
  const s = seed();
  const day = s.settings.demoDate;
  const free = s.instructors.find(
    (i) => !i.blocks.length && !assignments(s, i.id, day).length,
  )!;
  const busy = s.instructors.find((i) => assignments(s, i.id, day).length)!;
  applyMutation(s, {
    type: "absence",
    instructorId: free.id,
    block: {
      id: "duty",
      date: day,
      start: 540,
      end: 600,
      reason: "Papers",
      kind: "School duty",
    },
  });
  assert.equal(free.blocks[0].rate, free.hourlyRate);
  assert.equal(instructorDayStatus(free, day).status, "scheduled");
  const lesson = assignments(s, busy.id, day)[0];
  assert.throws(
    () =>
      applyMutation(s, {
        type: "move-block",
        instructorId: free.id,
        id: "duty",
        toInstructorId: busy.id,
        date: day,
        start: lesson.start,
        end: lesson.start + 30,
      }),
    /lesson|blocked/,
  );
  assert.equal(free.blocks.length, 1);
  applyMutation(s, {
    type: "move-block",
    instructorId: free.id,
    id: "duty",
    toInstructorId: free.id,
    date: day,
    start: 660,
    end: 720,
  });
  assert.equal(free.blocks[0].start, 660);
});

test("turn order puts members first and counts hours and absences", () => {
  const s = seed();
  const day = s.settings.demoDate;
  const rows = [...instructorRanking(s, day).values()];
  const lastMember = rows.findLastIndex((r) => r.membership === "Member");
  const firstOther = rows.findIndex((r) => r.membership !== "Member");
  assert.ok(firstOther > lastMember);
  const member = s.instructors.find((i) => i.membership === "Member")!;
  const before = instructorRanking(s, day).get(member.id)!;
  member.blocks.push({
    id: "sick",
    date: day,
    start: 540,
    end: 990,
    reason: "Sick",
    kind: "Absent",
  });
  const after = instructorRanking(s, day).get(member.id)!;
  assert.equal(after.absences, before.absences + 1);
  assert.equal(after.points, before.points + 4);
  assert.ok(after.position >= before.position);
});

test("back-to-back lessons in far areas raise a travel warning", () => {
  const warnings = travelWarnings(
    [
      { id: "a", start: 540, duration: 60, locationId: "seceda" },
      { id: "b", start: 600, duration: 60, locationId: "danter" },
      { id: "c", start: 720, duration: 60, locationId: "seceda" },
      { id: "d", start: 780, duration: 60, locationId: "seceda" },
    ],
    30,
  );
  assert.deepEqual([...warnings.keys()], ["b"]);
});

test("school symbols and member status survive saving settings and instructors", () => {
  const s = seed();
  assert.ok(s.settings.symbols?.length);
  const settings = mutationSchema.parse({
    type: "settings",
    settings: {
      ...s.settings,
      symbols: [{ id: "x", name: "Night skiing", icon: "Star", color: "red" }],
    },
  });
  applyMutation(s, settings as Mutation);
  assert.equal(s.settings.symbols?.[0].name, "Night skiing");
  const person = s.instructors[0];
  const saved = mutationSchema.parse({
    type: "instructor",
    instructor: { ...person, symbols: ["x"], membership: "External" },
  });
  applyMutation(s, saved as Mutation);
  assert.deepEqual(s.instructors[0].symbols, ["x"]);
  assert.equal(s.instructors[0].membership, "External");
});
