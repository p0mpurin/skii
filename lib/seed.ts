import {
  emptyOffice,
  DEFAULT_ONLINE_FEE,
  bookingAmounts,
} from "./office-model";
import {
  type Customer,
  type Instructor,
  type Snapshot,
  type Reservation,
  type Payment,
  type Person,
  type Course,
  ageGroups,
  languages,
  levels,
  sources,
  shiftDate,
  romeDate,
} from "./model";
import { groupSeats, price, recommendations } from "./rules";

function demoPayment(s: Snapshot, r: Reservation, index: number): Payment {
  const online = r.source === "Online storefront";
  const at =
    r.createdAt.slice(0, 10) <= s.settings.demoDate
      ? r.createdAt
      : s.settings.demoDate + "T10:30:00Z";
  return {
    id: "p" + index,
    reservationId: r.id,
    cents: r.total,
    kind: "Payment",
    method: online ? "Simulated card" : index % 4 === 0 ? "Cash" : "Card",
    allocation: bookingAmounts(s, r, online ? "Simulation" : "Desk"),
    at,
    businessDate: at.slice(0, 10),
  };
}

export function upgradeDemoPayments(s: Snapshot) {
  if (!s.demo) return s;
  const entriesByReservation = new Map<string, Payment[]>();
  for (const payment of s.payments) {
    const entries = entriesByReservation.get(payment.reservationId) ?? [];
    entries.push(payment);
    entriesByReservation.set(payment.reservationId, entries);
  }
  for (const r of s.reservations) {
    const number = Number(r.id.slice(3));
    const index = number - 1001;
    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= 200 ||
      r.id !== "PS-" + number ||
      r.voucher !== "demo-" + number ||
      r.prepaid ||
      r.status === "Cancelled" ||
      r.status === "No-show"
    )
      continue;
    const entries = entriesByReservation.get(r.id) ?? [];
    if (!entries.length && index % 5 === 1) {
      s.payments.push(demoPayment(s, r, index));
    } else if (
      entries.length === 1 &&
      entries[0].id === "p" + index &&
      entries[0].kind === "Deposit" &&
      !entries[0].allocation &&
      entries[0].cents === Math.round(r.total * 0.3)
    ) {
      Object.assign(entries[0], demoPayment(s, r, index));
    }
  }
  return s;
}
const first = [
  "Luca",
  "Sofia",
  "Matteo",
  "Anna",
  "Jonas",
  "Emma",
  "Marco",
  "Giulia",
  "Tobias",
  "Hannah",
  "David",
  "Clara",
  "Fabio",
  "Nina",
  "Paul",
  "Laura",
  "Elia",
  "Lena",
  "Stefan",
  "Mia",
  "Jan",
  "Marta",
  "Daniel",
  "Alina",
  "Thomas",
  "Elisa",
  "Felix",
  "Sara",
  "Martin",
  "Lea",
];
const last = [
  "Runggaldier",
  "Demetz",
  "Hofer",
  "Pichler",
  "Moroder",
  "Senoner",
  "Vinatzer",
  "Fischer",
  "Rainer",
  "Fontana",
  "Mair",
  "Cazl",
  "Winkler",
  "Costa",
  "Bernardi",
  "Pescosta",
  "Insam",
  "Ploner",
  "Dallago",
  "Rossi",
  "Bianchi",
  "Leitner",
  "Huber",
  "Pernthaler",
  "Schmid",
  "Gruber",
  "Gasser",
  "Dapunt",
  "Kofler",
  "Pellegrini",
];
export const standardShifts = () =>
  [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
    weekday,
    start: 540,
    end: 990,
    breaks: [{ start: 750, end: 810 }],
  }));
export function seed(demo = true): Snapshot {
  const date = demo ? process.env.PISTE_DEMO_DATE || "2027-01-19" : romeDate();
  const locations = [
    {
      id: "seceda",
      name: "Ortisei · Seceda",
      meetingPoint: "Blue flag at the Seceda cable car valley station",
    },
    {
      id: "mont-seuc",
      name: "Ortisei · Mont Sëuc",
      meetingPoint: "Ski school board at the Mont Sëuc top station",
    },
    {
      id: "danter",
      name: "Selva · Dantercepies",
      meetingPoint: "Ski school desk at the Dantercepies base station",
    },
  ];
  const instructors: Instructor[] = first.map((name, i) => ({
    id: "i" + i,
    name: name + " " + last[i],
    email: name.toLowerCase() + "@seceda.example",
    phone: "+39 0471 780 " + (310 + i),
    color: i % 8,
    active: true,
    disciplines:
      i % 6 === 4
        ? ["Snowboard"]
        : i % 3 === 0
          ? ["Ski", "Snowboard"]
          : ["Ski"],
    languages:
      i % 4 === 0
        ? ["it", "de", "en"]
        : i % 4 === 1
          ? ["de", "en"]
          : i % 4 === 2
            ? ["it", "en"]
            : ["it", "de"],
    qualifications: [
      "Level 1",
      "Level 2",
      ...(i % 3 === 0 ? ["Level 3", "Children specialist"] : []),
      ...(i % 7 === 0 ? ["Race coach"] : []),
    ],
    ageGroups: i % 5 === 4 ? ["Teens", "Adults"] : [...ageGroups],
    levels: i % 3 === 2 ? ["Beginner", "Intermediate"] : [...levels],
    locations:
      i < 17
        ? ["seceda", "mont-seuc", ...(i % 2 === 0 ? ["danter"] : [])]
        : ["mont-seuc", "danter"],
    hourlyRate: [4500, 4800, 4500, 5000][i % 4],
    preferredLessonIds: i % 6 === 4 ? ["snowboard-private"] : ["ski-private"],
    specializations: [
      "Carving and family lessons",
      "Children and confidence building",
      "First turns and technique",
      "All-mountain coaching",
      "Snowboard fundamentals",
    ][i % 5],
    shifts: standardShifts().map((shift) =>
      i === 4
        ? { ...shift, end: 720, breaks: [] }
        : i === 8
          ? { ...shift, start: 810, breaks: [] }
          : shift,
    ),
    blocks:
      i === 5 || i === 14
        ? [
            {
              id: "b" + i,
              date,
              start: 540,
              end: 990,
              reason: i === 5 ? "Annual leave" : "Training day",
            },
          ]
        : [],
  }));
  const customers: Customer[] = Array.from(
    { length: demo ? 500 : 0 },
    (_, i) => ({
      id: "c" + i,
      name: first[(i + 7) % 30] + " " + last[(Math.floor(i / 30) + i * 7) % 30],
      email: "guest" + (i + 1) + "@example.com",
      taxCode: "DEMO" + String(i + 1).padStart(12, "0"),
      phone: "+39 340 770 " + String(1000 + i),
      language: languages[i % 3],
      family:
        i % 4 === 0
          ? [
              {
                name:
                  first[(i + 14) % 30] +
                  " " +
                  last[(Math.floor(i / 30) + i * 7) % 30],
                age: 7 + (i % 7),
                level: "Beginner",
                language: languages[i % 3],
              },
            ]
          : [],
      notes: i % 13 === 0 ? "Visiting Val Gardena with family." : "",
    }),
  );
  const courses: Course[] = (
    demo
      ? ([
          [
            "Alpine Kids · First Turns",
            "Ski",
            "seceda",
            "i0",
            600,
            5,
            11,
            8,
            18500,
          ],
          [
            "Dolomites Adult Beginners",
            "Ski",
            "mont-seuc",
            "i6",
            600,
            16,
            99,
            8,
            21000,
          ],
          [
            "Junior Snowboard Camp",
            "Snowboard",
            "danter",
            "i18",
            810,
            9,
            16,
            6,
            19500,
          ],
          [
            "Alpine Kids · Next Steps",
            "Ski",
            "seceda",
            "i12",
            810,
            6,
            12,
            8,
            19500,
          ],
        ] as const)
      : []
  ).map(
    (
      [
        name,
        discipline,
        locationId,
        instructorId,
        start,
        minAge,
        maxAge,
        max,
        amount,
      ],
      i,
    ) => ({
      id: "g" + i,
      name,
      discipline,
      locationId,
      instructorId,
      min: 3,
      max,
      minAge,
      maxAge,
      level: i === 3 ? "Intermediate" : "Beginner",
      language: "en",
      qualification: minAge < 10 ? "Children specialist" : "Level 1",
      price: amount,
      published: true,
      sessions: [0, 1, 2].map((n) => ({
        id: "g" + i + "s" + n,
        date: shiftDate(date, n),
        start,
        duration: 120,
      })),
    }),
  );
  if (demo)
    courses.push({
      ...courses[0],
      id: "g4",
      name: "Alpine Kids · First Turns (Week 2)",
      sessions: courses[0].sessions.map((slot, n) => ({
        ...slot,
        id: "g4s" + n,
        date: shiftDate(slot.date, 7),
      })),
    });
  const data: Snapshot = {
    tenantId: "scuola-seceda",
    office: emptyOffice(),
    demo,
    settings: {
      name: "Scuola Sci Seceda",
      logoUrl: "",
      color: "#1765e9",
      email: "hello@seceda.example",
      phone: "+39 0471 780 310",
      locations,
      open: 540,
      close: 990,
      languages: [...languages],
      deposit: 100,
      onlineFeeCents: DEFAULT_ONLINE_FEE,
      skillCodes: demo ? ["ISO 1", "ISO 2", "ISO 3", "ISO 4"] : [],
      legalName: demo ? "Scuola Sci Seceda Demo" : undefined,
      weekendMarkup: 0,
      cancellation:
        "Cancel up to 48 hours before your lesson for a full refund.",
      confirmation: "Review online bookings",
      storefrontTitle: "Find your feet in the Dolomites.",
      storefrontCopy:
        "Private lessons and small group courses with local instructors in the heart of Val Gardena.",
      publicEnabled: true,
      demoDate: date,
      roles: [
        { name: "Elena Demetz", role: "Owner" },
        { name: "Luca Runggaldier", role: "Scheduler" },
        { name: "Anna Pichler", role: "Finance" },
      ],
    },
    instructors: demo ? instructors : [],
    customers,
    products: [
      {
        id: "ski-private",
        name: "Private ski lesson",
        discipline: "Ski",
        durations: [60, 90, 120, 150, 180],
        base: 6500,
        additional: 1600,
        earliest: 540,
        latest: 990,
        qualification: "Level 1",
        maxParticipants: 6,
      },
      {
        id: "board-private",
        name: "Private snowboard lesson",
        discipline: "Snowboard",
        durations: [60, 90, 120, 150, 180],
        base: 7000,
        additional: 1600,
        earliest: 540,
        latest: 990,
        qualification: "Level 1",
        maxParticipants: 6,
      },
    ],
    courses,
    reservations: [],
    payments: [],
    activity: [],
    nextNumber: 1201,
  };
  if (!demo) return data;
  const fullCourseCandidates: Reservation[] = [];
  for (let i = 0; i < 200; i++) {
    const customer = customers[(i * 7 + 11) % 500];
    const course = i < 23 ? courses[i % 4] : null;
    const offset =
      i < 56 ? 0 : i < 165 ? -(1 + ((i - 56) % 28)) : 1 + ((i - 165) % 30);
    const day = course?.sessions[0].date ?? shiftDate(date, offset);
    const product = data.products[i % 7 === 0 || i % 13 === 0 ? 1 : 0];
    const participant: Person = {
      name: course
        ? (customer.family[0]?.name ??
          first[(i + 7) % 30] + " " + customer.name.split(" ").at(-1))
        : customer.name,
      age: course ? Math.min(course.maxAge, course.minAge + 2) : 24 + (i % 38),
      level: course?.level ?? levels[i % 3],
      language: course?.language ?? customer.language,
    };
    const locationId =
      course?.locationId ??
      locations[i % 19 === 0 ? 2 : i % 6 === 0 ? 1 : 0].id;
    const base = {
      id: "PS-" + String(1001 + i),
      voucher: "demo-" + String(1001 + i),
      customerId: customer.id,
      productId: course ? null : product.id,
      courseId: course?.id ?? null,
      discipline: course?.discipline ?? product.discipline,
      date: day,
      start:
        course?.sessions[0].start ??
        [540, 570, 600, 630, 660, 810, 840, 870][i % 8],
      duration: course?.sessions[0].duration ?? [60, 90, 120][i % 3],
      locationId,
      participants: [participant],
      source: sources[i % 5 === 0 ? 1 : i % 5 === 1 ? 2 : i % 7 === 0 ? 4 : 0],
      status: (offset < 0
        ? i % 21 === 0
          ? "Cancelled"
          : "Completed"
        : i % 8 === 0
          ? "Pending"
          : "Confirmed") as Reservation["status"],
      instructorId: null,
      preferredInstructorId: null,
      requiredLanguage: null,
      total: 0,
      notes:
        i % 17 === 0 ? "Please meet the guest at the ski school flag." : "",
      createdAt: shiftDate(day > date ? date : day, -(i % 9)) + "T10:30:00Z",
    };
    const r: Reservation = {
      ...base,
      smsOptIn: offset === 0 && i % 4 === 0,
      total:
        course?.price ?? price(product, base.duration, 1, day, data.settings),
    };
    if (course && groupSeats(data, course) < 1) continue;
    if (!course && i % 9 !== 0 && i % 19 !== 0)
      r.instructorId = recommendations(data, r)[0]?.instructor.id ?? null;
    data.reservations.push(r);
    if (!course && day === date && !r.instructorId && i % 5 === 1)
      fullCourseCandidates.push(r);
  }
  // Bring one course to capacity while retaining the promised reservation count.
  const full = data.courses[2];
  for (const r of fullCourseCandidates) {
    if (groupSeats(data, full) === 0) break;
    Object.assign(r, {
      courseId: full.id,
      productId: null,
      discipline: full.discipline,
      start: full.sessions[0].start,
      duration: full.sessions[0].duration,
      locationId: full.locationId,
      participants: r.participants.map((p) => ({
        ...p,
        age: 12,
        level: full.level,
      })),
      total: full.price,
    });
  }
  data.payments = data.reservations
    .filter((r) => r.status !== "Cancelled")
    .map((r) => demoPayment(data, r, Number(r.id.slice(3)) - 1001));
  data.office.invoices = data.reservations
    .filter(
      (r) =>
        r.status === "Completed" &&
        data.payments.some(
          (p) => p.reservationId === r.id && p.cents === r.total,
        ),
    )
    .slice(0, 5)
    .map((r, i) => ({
      id: "invoice-demo-" + i,
      number: "DEMO/" + String(40 + i),
      date: r.date,
      customer: customers.find((c) => c.id === r.customerId)?.name ?? "Guest",
      total: r.total,
      tax: 0,
      reservationId: r.id,
      sdi: i < 3 ? "DEMO-SDI-" + (2027000 + i) : "",
      status: i < 3 ? "Accepted" : i === 3 ? "Sent" : "Draft",
      documentUrl: "",
    }));
  const examplePayouts = [
    { status: "paid", offset: -3, amount: 218400 },
    { status: "pending", offset: 2, amount: 142750 },
  ];
  data.office.payouts = examplePayouts.map((p, i) => ({
    id: "po_demo_" + (i + 1),
    status: p.status,
    amount: p.amount,
    currency: "eur",
    arrival: shiftDate(date, p.offset),
    observedAt: 0,
  }));
  data.activity = data.reservations
    .filter((r) => r.date === date)
    .slice(24, 31)
    .reverse()
    .map((r, i) => ({
      id: "a" + i,
      reservationId: r.id,
      title:
        i % 3 === 0
          ? "Payment received"
          : i % 3 === 1
            ? "New online reservation"
            : "Lesson assigned",
      detail: customers.find((c) => c.id === r.customerId)?.name + " · " + r.id,
      at: date + "T08:" + String(55 - i * 6).padStart(2, "0") + ":00Z",
    }));
  for (const instructor of instructors.slice(0, 3))
    instructor.disciplines.push("Ski mountaineering");
  data.products.push({
    id: "mountaineering-private",
    name: "Private ski mountaineering",
    discipline: "Ski mountaineering",
    durations: [120, 180, 240],
    base: 8500,
    additional: 1800,
    earliest: 540,
    latest: 990,
    qualification: "Level 1",
    maxParticipants: 5,
    minAge: 13,
  });
  return data;
}
