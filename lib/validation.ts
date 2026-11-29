import { z } from "zod";
import {
  ageGroups,
  disciplines,
  fullName,
  languages,
  levels,
  sexes,
  sources,
  statuses,
} from "./model";
import { validDate } from "./rules";
const id = z.string().trim().min(1).max(90);
const text = z.string().trim().min(1).max(160);
const notes = z.string().trim().max(3000);
const email = z.email().max(160);
const language = z.enum(languages);
const level = z.enum(levels);
const phone = z.string().trim().max(50);
const minute = z.number().int().min(0).max(1440);
const duration = z.number().int().min(30).max(480).multipleOf(15);
const day = z.string().refine(validDate, "Choose a valid date.");
const cents = z.number().int().min(0).max(10000000);
const discipline = z.enum(disciplines);
const nameFields = {
  name: text,
  firstName: text.optional(),
  lastName: text.optional(),
};
const taxCode = z
  .string()
  .trim()
  .toUpperCase()
  .regex(
    /^(?:[A-Z0-9]{16}|[0-9]{11})?$/,
    "Enter a 16-character codice fiscale or an 11-digit numeric code.",
  )
  .optional();
const imageUrl = z
  .union([z.literal(""), z.url({ protocol: /^https$/ })])
  .optional();
export const personSchema = z
  .object({
    ...nameFields,
    sex: z.enum(sexes).optional(),
    age: z.number().int().min(3).max(110),
    level,
    language,
  })
  .transform((person) =>
    person.firstName && person.lastName
      ? { ...person, ...fullName(person.firstName, person.lastName) }
      : person,
  );
const range = z
  .object({ start: minute, end: minute })
  .refine((w) => w.start < w.end, "End time must follow start time.");
const block = z
  .object({ id, date: day, reason: text, start: minute, end: minute })
  .refine((w) => w.start < w.end, "End time must follow start time.");
const shift = z
  .object({
    weekday: z.number().int().min(0).max(6),
    start: minute,
    end: minute,
    breaks: z.array(range).max(6),
  })
  .refine(
    (sh) =>
      sh.start < sh.end &&
      sh.breaks.every((b) => b.start >= sh.start && b.end <= sh.end),
    "Working hours must contain breaks.",
  );
const contact = z.object({ ...nameFields, email, phone, language });
const customer = contact.extend({
  id,
  family: z.array(personSchema).max(30),
  notes,
  taxCode,
});
const input = z.object({
  productId: id.optional(),
  courseId: id.optional(),
  date: day,
  start: minute,
  duration,
  locationId: id,
  participants: z.array(personSchema).min(1).max(20),
  customer: contact.extend({ id: id.optional(), taxCode }),
  source: z.enum(sources),
  instructorId: id.nullable().optional(),
  preferredInstructorId: id.nullable().optional(),
  requiredLanguage: language.nullable().optional(),
  notes: notes.optional(),
  checkout: z.literal("Full").optional(),
  deskPaymentMethod: z.enum(["Card", "Cash", "Bank transfer"]).optional(),
  simulateFailure: z.boolean().optional(),
});
const instructor = contact.omit({ language: true }).extend({
  id,
  color: z.number().int().min(0).max(7),
  active: z.boolean(),
  taxCode,
  disciplines: z.array(discipline).min(1).max(disciplines.length),
  languages: z.array(language).min(1).max(3),
  qualifications: z.array(text).max(15),
  ageGroups: z.array(z.enum(ageGroups)).max(3),
  levels: z.array(level).max(3),
  locations: z.array(id).min(1).max(20),
  specializations: notes,
  shifts: z
    .array(shift)
    .max(7)
    .refine(
      (shifts) => new Set(shifts.map((s) => s.weekday)).size === shifts.length,
    ),
  blocks: z.array(block).max(200),
});
const course = z.object({
  id,
  name: text,
  discipline,
  imageUrl,
  locationId: id,
  sessions: z
    .array(z.object({ id, date: day, start: minute, duration }))
    .min(1)
    .max(31),
  min: z.number().int().min(1).max(100),
  max: z.number().int().min(1).max(100),
  minAge: z.number().int().min(3).max(110),
  maxAge: z.number().int().min(3).max(110),
  level,
  language,
  instructorId: id.nullable(),
  qualification: text,
  price: cents.min(1),
  published: z.boolean(),
});
const product = z.object({
  id,
  name: text,
  discipline,
  imageUrl,
  minAge: z.number().int().min(3).max(110).optional(),
  maxAge: z.number().int().min(3).max(110).optional(),
  durations: z.array(duration).min(1).max(12),
  base: cents.min(1),
  additional: cents,
  earliest: minute,
  latest: minute,
  qualification: text,
  maxParticipants: z.number().int().min(1).max(20),
});
const settings = contact.omit({ language: true }).extend({
  logoUrl: z.union([z.literal(""), z.url({ protocol: /^https$/ })]),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  locations: z
    .array(z.object({ id, name: text, meetingPoint: text }))
    .min(1)
    .max(20),
  open: minute,
  close: minute,
  languages: z.array(language).min(1).max(3),
  deposit: z.number().int().min(1).max(100),
  onlineFeeCents: z.number().int().min(0).max(1500).optional(),
  legalName: z.string().trim().max(160).optional(),
  taxId: z.string().trim().max(50).optional(),
  weekendMarkup: z.number().int().min(0).max(200),
  cancellation: notes,
  confirmation: z.enum(["Confirm automatically", "Review online bookings"]),
  storefrontTitle: text,
  storefrontCopy: notes,
  publicEnabled: z.boolean(),
  demoDate: day,
  roles: z
    .array(
      z.object({ name: text, role: z.enum(["Owner", "Scheduler", "Finance"]) }),
    )
    .max(20),
});
export const mutationSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("booking"), input }),
  z.object({
    type: z.literal("schedule"),
    id,
    date: day,
    start: minute,
    duration,
    instructorId: id.nullable(),
  }),
  z.object({ type: z.literal("bulk"), ids: z.array(id).max(200) }),
  z.object({ type: z.literal("status"), id, status: z.enum(statuses) }),
  z.object({ type: z.literal("notes"), id, notes }),
  z.object({
    type: z.literal("participants"),
    id,
    people: z.array(personSchema).min(1).max(20),
  }),
  z.object({
    type: z.literal("move"),
    id,
    courseId: id,
    participantIndex: z.number().int().min(0).max(19).optional(),
  }),
  z.object({
    type: z.literal("payment"),
    id,
    cents: cents.min(1),
    kind: z.enum(["Deposit", "Payment", "Refund"]),
    method: z.enum(["Simulated card", "Card", "Cash", "Bank transfer"]),
  }),
  z.object({ type: z.literal("instructor"), instructor }),
  z.object({ type: z.literal("absence"), instructorId: id, block }),
  z.object({ type: z.literal("remove-absence"), instructorId: id, id }),
  z.object({ type: z.literal("customer"), customer }),
  z.object({ type: z.literal("course"), course }),
  z.object({ type: z.literal("product"), product }),
  z.object({ type: z.literal("settings"), settings }),
  z.object({
    type: z.literal("request-info"),
    id,
    fields: z
      .array(z.enum(["phone", "participants"]))
      .min(1)
      .max(2),
  }),
  z.object({
    type: z.literal("invoice"),
    invoice: z.object({
      id,
      number: text,
      date: day,
      customer: text,
      taxCode,
      total: cents.min(1),
      tax: cents,
      reservationId: z.string().max(90),
      sdi: z.string().max(120),
      status: z.enum(["Draft", "Sent", "Accepted", "Rejected"]),
      documentUrl: z.union([z.literal(""), z.url({ protocol: /^https$/ })]),
    }),
  }),
  z.object({ type: z.literal("reset") }),
]);
export const publicBookingSchema = input
  .omit({
    source: true,
    notes: true,
    deskPaymentMethod: true,
    instructorId: true,
    requiredLanguage: true,
    customer: true,
  })
  .extend({ customer: contact, checkout: z.literal("Full") });
