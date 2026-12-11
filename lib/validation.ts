import { z } from "zod";
import {
  ageGroups,
  disciplines,
  fullName,
  languages,
  lessonTypes,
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
const signedCents = z.number().int().min(-10000000).max(10000000);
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
    birthYear: z.number().int().min(1900).max(2100).optional(),
    ...nameFields,
    sex: z.enum(sexes).optional(),
    skillCode: z.string().trim().max(30).optional(),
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
const blockKind = z.enum([
  "Unavailable",
  "Absent",
  "School duty",
  "Field work",
  "Course duty",
  "Ski club",
  "Office",
]);
const block = z
  .object({
    id,
    date: day,
    reason: text,
    start: minute,
    end: minute,
    kind: blockKind.optional(),
    rate: cents.optional(),
  })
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
const spokenLanguage = z.enum(["en", "it", "de", "fr", "es", "ru", "pl"]);
const contact = z.object({ ...nameFields, email, phone, language });
const postalAddress = z.object({
  street: z.string().trim().max(80),
  zip: z.string().trim().max(12),
  city: z.string().trim().max(60),
  country: z.string().trim().max(60),
});
const customer = contact.extend({
  id,
  family: z.array(personSchema).max(30),
  notes,
  taxCode,
  nonResident: z.boolean().optional(),
  address: postalAddress.optional(),
});
const input = z.object({
  productId: id.optional(),
  courseId: id.optional(),
  date: day,
  start: minute,
  duration,
  locationId: id,
  participants: z.array(personSchema).min(1).max(20),
  customer: contact.extend({
    id: id.optional(),
    taxCode,
    nonResident: z.boolean().optional(),
    address: z
      .object({
        street: z.string().trim().max(80),
        zip: z.string().trim().max(12),
        city: z.string().trim().max(60),
        country: z.string().trim().max(60),
      })
      .optional(),
    hotel: z.string().trim().max(120).optional(),
    nationality: z.string().trim().max(60).optional(),
    privacy: z.boolean().optional(),
    marketing: z.boolean().optional(),
  }),
  requested: z.boolean().optional(),
  source: z.enum(sources),
  instructorId: id.nullable().optional(),
  preferredInstructorId: id.nullable().optional(),
  requiredLanguage: spokenLanguage.nullable().optional(),
  notes: notes.optional(),
  smsOptIn: z.boolean().optional(),
  partnerId: z.uuid().optional(),
  prepaidCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-F0-9]{20}$/)
    .optional(),
  checkout: z.literal("Full").optional(),
  deskPaymentMethod: z
    .enum(["Card", "Cash", "Bank transfer", "Account credit"])
    .optional(),
  simulateFailure: z.boolean().optional(),
  discount: z
    .object({
      cents: cents.min(1),
      reason: z.string().trim().min(3).max(120),
    })
    .optional(),
  extras: z
    .array(
      z.object({ serviceId: id, quantity: z.number().int().min(1).max(20) }),
    )
    .max(10)
    .optional(),
});
const deskMethod = z.enum(["Cash", "Card", "Bank transfer"]);
const instructor = contact.omit({ language: true }).extend({
  id,
  color: z.number().int().min(0).max(7),
  active: z.boolean(),
  taxCode,
  disciplines: z.array(discipline).min(1).max(disciplines.length),
  languages: z.array(spokenLanguage).min(1).max(7),
  qualifications: z.array(text).max(15),
  ageGroups: z.array(z.enum(ageGroups)).max(3),
  levels: z.array(level).max(3),
  locations: z.array(id).min(1).max(20),
  specializations: notes,
  preferredLessonIds: z.array(id).max(100).optional(),
  lessonTypes: z.array(z.enum(lessonTypes)).min(1).max(2).optional(),
  hourlyRate: cents.optional(),
  shifts: z
    .array(shift)
    .max(7)
    .refine(
      (shifts) => new Set(shifts.map((s) => s.weekday)).size === shifts.length,
    ),
  blocks: z.array(block).max(800),
  membership: z.enum(["Member", "Associate", "External"]).optional(),
  symbols: z.array(id).max(20).optional(),
});
/** What an instructor may change about their own teaching in Ski Pilot. */
export const teachingProfileSchema = instructor
  .pick({
    disciplines: true,
    languages: true,
    qualifications: true,
    ageGroups: true,
    levels: true,
    locations: true,
    specializations: true,
    preferredLessonIds: true,
  })
  .extend({
    ageGroups: z.array(z.enum(ageGroups)).min(1).max(3),
    levels: z.array(level).min(1).max(3),
    lessonTypes: z.array(z.enum(lessonTypes)).min(1).max(2),
  });
const channelRates = {
  onlineRate: cents.min(1).optional(),
  partnerRate: cents.min(1).optional(),
  promotion: z
    .object({
      start: day,
      end: day,
      percent: z.number().int().min(1).max(90),
    })
    .refine(
      (value) => value.start <= value.end,
      "Promotion end must follow its start.",
    )
    .optional(),
};
const course = z.object({
  ...channelRates,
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
  ...channelRates,
  id,
  name: text,
  discipline,
  imageUrl,
  minAge: z.number().int().min(3).max(110).optional(),
  maxAge: z.number().int().min(3).max(110).optional(),
  durations: z.array(duration).min(1).max(12),
  packageDays: z.number().int().min(1).max(7).optional(),
  base: cents.min(1),
  additional: cents,
  earliest: minute,
  latest: minute,
  qualification: text,
  maxParticipants: z.number().int().min(1).max(20),
});
const fiscalAddress = z.object({
  street: z.string().trim().min(1).max(60),
  zip: z.string().regex(/^[0-9]{5}$/),
  city: z.string().trim().min(1).max(60),
  province: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/),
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
  fiscalAddress: fiscalAddress.optional(),
  autoAssign: z.boolean().optional(),
  showInactiveInstructors: z.boolean().optional(),
  requireTaxCode: z.boolean().optional(),
  skillCodes: z.array(z.string().trim().min(1).max(30)).max(30).optional(),
  symbols: z
    .array(
      z.object({
        id,
        name: z.string().trim().min(1).max(40),
        letters: z.string().trim().max(2).optional(),
        icon: z.enum([
          "Adaptive skiing",
          "Skier",
          "First aid",
          "Medal",
          "Teacher",
          "Photo",
          "Night",
          "Letters",
          "Star",
          "Child",
          "Award",
          "Mountain",
          "Heart",
          "Shield",
          "Snowflake",
          "Flag",
        ]),
        color: z.enum(["blue", "green", "amber", "red", "violet"]),
      }),
    )
    .max(20)
    .optional(),
  requiredFields: z
    .array(z.enum(["phone", "address"]))
    .max(2)
    .optional(),
  requirePrivacy: z.boolean().optional(),
  travelMinutes: z.number().int().min(0).max(180).optional(),
  absencePenaltyHours: z.number().int().min(0).max(40).optional(),
  services: z
    .array(
      z.object({
        id,
        name: text,
        category: z.enum(["Rental", "Transport", "Kindergarten", "Other"]),
        price: cents,
        provider: z.string().trim().max(120),
        active: z.boolean(),
      }),
    )
    .max(60)
    .optional(),
  seasonStart: day.optional(),
  seasonEnd: day.optional(),
  planningLookbackDays: z.number().int().min(0).max(120).optional(),
  demoDate: day,
  roles: z
    .array(
      z.object({ name: text, role: z.enum(["Owner", "Scheduler", "Finance"]) }),
    )
    .max(20),
});
export const mutationSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("booking"), input }),
  z.object({ type: z.literal("sale"), items: z.array(input).min(1).max(20) }),
  z.object({
    type: z.literal("schedule"),
    id,
    date: day,
    start: minute,
    duration,
    instructorId: id.nullable(),
  }),
  z.object({
    type: z.literal("assign"),
    items: z
      .array(
        z.object({
          id,
          kind: z.enum(["private", "course"]),
          from: id.nullable(),
          instructorId: id,
          date: day.optional(),
          start: minute.optional(),
        }),
      )
      .min(1)
      .max(1000),
  }),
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
  z.object({
    type: z.literal("bulk-block"),
    instructorId: id,
    kind: blockKind,
    reason: z.string().trim().max(160),
    from: day,
    to: day,
    weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
    start: minute,
    end: minute,
  }),
  z.object({
    type: z.literal("remove-blocks"),
    instructorId: id,
    ids: z.array(id).min(1).max(800),
  }),
  z.object({
    type: z.literal("move-block"),
    instructorId: id,
    id,
    toInstructorId: id,
    date: day,
    start: minute,
    end: minute,
  }),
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
      xml: z
        .object({
          recipientAddress: fiscalAddress,
          vatId: z
            .string()
            .trim()
            .regex(/^(?:IT)?[0-9]{11}$/i)
            .optional(),
          recipientCode: z
            .string()
            .trim()
            .toUpperCase()
            .regex(/^[A-Z0-9]{7}$/),
          description: z.string().trim().min(1).max(200),
          rate: z.number().min(0).max(100).multipleOf(0.01),
          nature: z
            .enum([
              "N1",
              "N2.1",
              "N2.2",
              "N3.1",
              "N3.2",
              "N3.3",
              "N3.4",
              "N3.5",
              "N3.6",
              "N4",
              "N5",
              "N6.1",
              "N6.2",
              "N6.3",
              "N6.4",
              "N6.5",
              "N6.6",
              "N6.7",
              "N6.8",
              "N6.9",
              "N7",
            ])
            .optional(),
          sequence: z
            .string()
            .trim()
            .toUpperCase()
            .regex(/^[A-Z0-9]{1,5}$/),
        })
        .optional(),
    }),
  }),
  z.object({
    type: z.literal("instructor-payment"),
    payment: z.object({
      id,
      instructorId: id,
      date: day,
      cents: cents.min(1),
      kind: z.enum(["Advance", "Settlement"]),
      reference: text,
    }),
  }),
  z.object({
    type: z.literal("fiscal-reference"),
    paymentId: id,
    reference: text,
  }),
  z.object({
    type: z.literal("issue-credit"),
    credit: z
      .object({
        id: z.string().regex(/^[A-F0-9]{20}$/),
        customer: text,
        date: day,
        issuedCents: cents.min(1),
        paymentMethod: z.enum(["Card", "Cash", "Bank transfer"]),
        reference: text,
        productId: id.optional(),
        units: z.number().int().min(1).max(100).optional(),
      })
      .refine((value) => !!value.productId === !!value.units),
  }),
  z.object({
    type: z.literal("partner"),
    partner: z.object({
      id: z.uuid(),
      name: text,
      active: z.boolean(),
      commissionPercent: z.number().int().min(0).max(100),
    }),
  }),
  z.object({
    type: z.literal("check-in"),
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^(?:SO|PS)-[0-9]{1,10}$/),
    date: day,
  }),
  z.object({ type: z.literal("acknowledge-instructor-absence"), id }),
  z.object({
    type: z.literal("replace-absent-instructor"),
    reportId: id,
    lessonId: id,
    kind: z.enum(["private", "course"]),
    instructorId: id,
  }),
  z.object({
    type: z.literal("payment-method"),
    id,
    method: deskMethod,
  }),
  z.object({
    type: z.literal("cash-entry"),
    entry: z.object({
      id,
      kind: z.enum([
        "Cash entry",
        "Account credit",
        "Credit return",
        "Third-party",
      ]),
      cents: cents.min(1),
      out: z.boolean().optional(),
      method: deskMethod,
      description: z.string().trim().max(160),
      customerId: id.optional(),
      serviceId: id.optional(),
    }),
  }),
  z.object({ type: z.literal("delete-cash-entry"), id }),
  z.object({
    type: z.literal("close-shift"),
    id,
    operator: z.string().trim().min(1).max(120),
    // Net per method, so a method can be negative after money went out.
    counted: z.object({
      Cash: signedCents,
      Card: signedCents,
      "Bank transfer": signedCents,
    }),
    note: z.string().trim().max(500),
  }),
  z.object({
    type: z.literal("reset"),
    scale: z.enum(["standard", "stress"]).optional(),
  }),
]);
export const publicBookingSchema = input
  .omit({
    source: true,
    notes: true,
    deskPaymentMethod: true,
    prepaidCode: true,
    discount: true,
    extras: true,
    requested: true,
    instructorId: true,
    requiredLanguage: true,
    customer: true,
  })
  .extend({
    customer: contact.extend({
      taxCode,
      nonResident: z.boolean().optional(),
    }),
    checkout: z.literal("Full"),
  });
/** Several lessons paid together online: all are booked, or none. */
export const publicCartSchema = z.object({
  cart: z.array(publicBookingSchema).min(1).max(8),
});
