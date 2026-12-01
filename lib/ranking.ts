/**
 * Instructor turn order ("classifica maestri"). School members come before
 * associates and external instructors; within a group, whoever has fewer
 * points is next. Points are the hours already given to them this season,
 * with a penalty for each absence.
 */
import {
  active,
  isPaidBlock,
  privateSessions,
  season,
  type Membership,
  type Snapshot,
} from "./model";

export const DEFAULT_ABSENCE_PENALTY = 4;

export type Standing = {
  id: string;
  position: number;
  points: number;
  lessonHours: number;
  dutyHours: number;
  absences: number;
  membership: Membership;
};

const order: Record<Membership, number> = {
  Member: 0,
  Associate: 1,
  External: 2,
};

export function instructorRanking(s: Snapshot, today: string) {
  const { start } = season(s.settings, today);
  const inSeason = (date: string) => date >= start && date <= today;
  const minutes = new Map<string, number>();
  const add = (id: string, value: number) =>
    minutes.set(id, (minutes.get(id) ?? 0) + value);
  for (const r of s.reservations)
    if (r.instructorId && !r.courseId && r.date <= today && active(r))
      for (const slot of privateSessions(r))
        if (inSeason(slot.date)) add(r.instructorId, slot.duration);
  for (const c of s.courses)
    if (c.instructorId && c.published)
      for (const slot of c.sessions)
        if (inSeason(slot.date)) add(c.instructorId, slot.duration);
  const penalty = s.settings.absencePenaltyHours ?? DEFAULT_ABSENCE_PENALTY;
  const rows = s.instructors
    .filter((i) => i.active)
    .map((i) => {
      const blocks = i.blocks.filter((b) => inSeason(b.date));
      const dutyHours =
        blocks
          .filter(isPaidBlock)
          .reduce((sum, b) => sum + b.end - b.start, 0) / 60;
      const absences = new Set(
        blocks.filter((b) => b.kind === "Absent").map((b) => b.date),
      ).size;
      const lessonHours = (minutes.get(i.id) ?? 0) / 60;
      return {
        id: i.id,
        name: i.name,
        membership: i.membership ?? ("Member" as Membership),
        lessonHours,
        dutyHours,
        absences,
        points:
          Math.round((lessonHours + dutyHours + absences * penalty) * 10) / 10,
      };
    })
    .sort(
      (a, b) =>
        order[a.membership] - order[b.membership] ||
        a.points - b.points ||
        a.name.localeCompare(b.name),
    );
  return new Map<string, Standing>(
    rows.map((row, index) => [row.id, { ...row, position: index + 1 }]),
  );
}
