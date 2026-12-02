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
  type AddOnService,
  type SpokenLanguage,
  type DeskMethod,
} from "./model";
import { assignments, groupSeats, price, recommendations } from "./rules";
import { shiftSummary } from "./takings";

const deskStaff = ["Luca Runggaldier", "Elena Demetz", "Anna Pichler"];
const towns = [
  ["Ortisei", "39046", "Italia"],
  ["Milano", "20121", "Italia"],
  ["Bolzano", "39100", "Italia"],
  ["München", "80331", "Deutschland"],
  ["Verona", "37121", "Italia"],
  ["Innsbruck", "6020", "Österreich"],
  ["Bologna", "40121", "Italia"],
  ["Stuttgart", "70173", "Deutschland"],
] as const;
const streets = [
  "Via Roma",
  "Via Dante",
  "Hauptstraße",
  "Via Mazzini",
  "Bahnhofstraße",
  "Corso Italia",
];
function demoPayment(s: Snapshot, r: Reservation, index: number): Payment {
  const online = r.source === "Online storefront";
  const at =
    r.createdAt.slice(0, 10) <= s.settings.demoDate
      ? r.createdAt
      : s.settings.demoDate +
        "T0" +
        (8 + (index % 3)) +
        ":" +
        String((index * 7) % 60).padStart(2, "0") +
        ":00Z";
  return {
    id: "p" + index,
    reservationId: r.id,
    cents: r.total,
    kind: "Payment",
    method: online ? "Simulated card" : index % 4 === 0 ? "Cash" : "Card",
    allocation: bookingAmounts(s, r, online ? "Simulation" : "Desk"),
    at,
    businessDate: at.slice(0, 10),
    // Demo payments fall on every ninth booking: spread them over the desk.
    operator: online
      ? "Online"
      : deskStaff[Math.floor(index / 9) % deskStaff.length],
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
export type DemoScale = "standard" | "stress";
/** Stress-test school size: a large Dolomites school at peak season. */
export const STRESS = { instructors: 150, customers: 5000 } as const;
export function seed(
  demo = true,
  scale: DemoScale = (process.env.PISTE_DEMO_SCALE as DemoScale) || "standard",
): Snapshot {
  const stress = demo && scale === "stress";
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
  const instructors: Instructor[] = Array.from(
    { length: stress ? STRESS.instructors : 30 },
    (_, i) => {
      const name = first[i % 30];
      return { name, surname: last[(i + Math.floor(i / 30) * 7) % 30], i };
    },
  ).map(({ name, surname, i }) => ({
    id: "i" + i,
    name: name + " " + surname,
    email: name.toLowerCase() + (i < 30 ? "" : "." + i) + "@seceda.example",
    phone:
      i < 30
        ? "+39 0471 780 " + (310 + i)
        : "+39 0471 781 " + String(i).padStart(3, "0"),
    color: i % 8,
    active: true,
    disciplines:
      i % 6 === 4
        ? ["Snowboard"]
        : i % 3 === 0
          ? ["Ski", "Snowboard"]
          : ["Ski"],
    // A few instructors also teach in another language.
    languages: [
      ...((i % 4 === 0
        ? ["it", "de", "en"]
        : i % 4 === 1
          ? ["de", "en"]
          : i % 4 === 2
            ? ["it", "en"]
            : ["it", "de"]) as SpokenLanguage[]),
      ...(i % 11 === 1 ? (["fr"] as const) : []),
      ...(i % 13 === 2 ? (["ru"] as const) : []),
      ...(i % 17 === 3 ? (["pl"] as const) : []),
      ...(i % 19 === 5 ? (["es"] as const) : []),
    ],
    qualifications: [
      "Level 1",
      "Level 2",
      ...(i % 3 === 0 ? ["Level 3", "Children specialist"] : []),
      ...(i % 7 === 0 ? ["Race coach"] : []),
    ],
    ageGroups: i % 5 === 4 ? ["Teens", "Adults"] : [...ageGroups],
    levels: i % 3 === 2 ? ["Beginner", "Intermediate"] : [...levels],
    locations:
      i % 30 < 17
        ? ["seceda", "mont-seuc", ...(i % 2 === 0 ? ["danter"] : [])]
        : ["mont-seuc", "danter"],
    hourlyRate: [4500, 4800, 4500, 5000][i % 4],
    symbols: [
      ...(i % 3 === 0 ? ["kids"] : []),
      ...(i % 7 === 0 ? ["race"] : []),
      ...(i % 9 === 4 ? ["freeride"] : []),
      ...(i % 14 === 6 ? ["adaptive"] : []),
      ...(i % 8 === 1 ? ["host"] : []),
    ],
    membership:
      i % 13 === 12 ? "External" : i % 10 === 7 ? "Associate" : "Member",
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
      i === 5 || i === 14 || (i >= 30 && i % 23 === 0)
        ? [
            {
              id: "b" + i,
              date,
              start: 540,
              end: 990,
              kind: i === 5 || i === 14 ? "Unavailable" : "Absent",
              reason:
                i === 5
                  ? "Annual leave"
                  : i === 14
                    ? "Training day"
                    : "Sick leave",
            },
          ]
        : [],
  }));
  const customers: Customer[] = Array.from(
    { length: demo ? (stress ? STRESS.customers : 500) : 0 },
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
      address: {
        street: streets[i % streets.length] + " " + (1 + (i % 87)),
        zip: towns[i % towns.length][1],
        city: towns[i % towns.length][0],
        country: towns[i % towns.length][2],
      },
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
  if (stress) addStressSeason(data, date);
  addDemoDuties(data, date);
  data.settings.symbols = [
    {
      id: "kids",
      name: "Great with small children",
      icon: "Child",
      color: "green",
    },
    { id: "race", name: "Race training", icon: "Award", color: "amber" },
    {
      id: "freeride",
      name: "Freeride and off-piste",
      icon: "Mountain",
      color: "violet",
    },
    {
      id: "adaptive",
      name: "Adaptive skiing",
      icon: "Adaptive skiing",
      color: "blue",
    },
    {
      id: "host",
      name: "Hotel guest host",
      icon: "Letters",
      color: "red",
      letters: "H",
    },
  ];
  data.settings.services = demoServices();
  addDemoCash(data, date);
  return data;
}

/**
 * Fill the busiest weeks around the demo date the way a large school sees
 * them: most instructors teach two or three private lessons a day, a few are
 * absent and a queue of fresh bookings waits for an instructor.
 */
function addStressSeason(data: Snapshot, date: string) {
  const busy = new Map<string, { start: number; end: number }[]>();
  const occupy = (
    instructorId: string,
    day: string,
    start: number,
    end: number,
  ) => {
    const key = instructorId + "|" + day;
    const list = busy.get(key);
    if (list) list.push({ start, end });
    else busy.set(key, [{ start, end }]);
  };
  for (const r of data.reservations)
    if (r.instructorId)
      occupy(r.instructorId, r.date, r.start, r.start + r.duration);
  for (const c of data.courses)
    if (c.instructorId)
      for (const slot of c.sessions)
        occupy(
          c.instructorId,
          slot.date,
          slot.start,
          slot.start + slot.duration,
        );
  const free = (i: Instructor, day: string, start: number, end: number) => {
    const shift = i.shifts.find(
      (item) => item.weekday === new Date(day + "T12:00:00Z").getUTCDay(),
    );
    if (!shift || start < shift.start || end > shift.end) return false;
    const clash = (w: { start: number; end: number }) =>
      w.start < end && start < w.end;
    if (shift.breaks.some(clash)) return false;
    if (i.blocks.some((b) => b.date === day && clash(b))) return false;
    return !(busy.get(i.id + "|" + day) ?? []).some(clash);
  };
  const morning = [
    [540, 120],
    [540, 180],
    [600, 120],
    [570, 150],
    [660, 90],
  ] as const;
  const afternoon = [
    [810, 120],
    [840, 150],
    [870, 120],
    [930, 60],
    [810, 180],
  ] as const;
  // Deterministic pseudo-random numbers keep every reset identical.
  let state = 20270119;
  const random = () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
  let number = data.nextNumber;
  const add = (
    day: string,
    offset: number,
    start: number,
    duration: number,
    instructor: Instructor | null,
    locationId: string,
    discipline: "Ski" | "Snowboard",
  ) => {
    const product = data.products.find((p) => p.discipline === discipline)!;
    const customer =
      data.customers[Math.floor(random() * data.customers.length)];
    const id = "PS-" + number;
    const index = number - 1001;
    number++;
    const roll = random();
    // Walk-ins and overnight online bookings give the demo day real sales:
    // many of today's lessons and a share of upcoming ones were booked today.
    const bookedToday =
      offset >= 0 &&
      random() < (offset === 0 ? 0.22 : offset <= 7 ? 0.045 : 0.02);
    const status: Reservation["status"] =
      offset < 0
        ? roll < 0.04
          ? "Cancelled"
          : roll < 0.06
            ? "No-show"
            : "Completed"
        : roll < 0.06
          ? "Pending"
          : "Confirmed";
    const party = roll < 0.25 ? 2 : 1;
    const participants: Person[] = Array.from({ length: party }, (_, n) => ({
      name: n ? (customer.family[0]?.name ?? customer.name) : customer.name,
      age: n ? 8 + (index % 9) : 19 + (index % 45),
      level: levels[(index + n) % 3],
      language: customer.language,
    }));
    const base = {
      id,
      voucher: "demo-" + id.slice(3),
      customerId: customer.id,
      productId: product.id,
      courseId: null,
      discipline,
      date: day,
      start,
      duration,
      locationId,
      participants,
      source: sources[roll < 0.55 ? 1 : roll < 0.8 ? 0 : roll < 0.92 ? 2 : 4],
      status,
      instructorId: instructor?.id ?? null,
      preferredInstructorId: null,
      requiredLanguage: null,
      notes: index % 41 === 0 ? "First time on skis, a little nervous." : "",
      createdAt: bookedToday
        ? date +
          "T0" +
          (6 + (index % 4)) +
          ":" +
          String((index * 7) % 60).padStart(2, "0") +
          ":00Z"
        : shiftDate(offset > 0 ? date : day, -(1 + (index % 18))) +
          "T" +
          String(7 + (index % 10)).padStart(2, "0") +
          ":" +
          String((index * 13) % 60).padStart(2, "0") +
          ":00Z",
      smsOptIn: offset === 0 && index % 3 === 0,
    };
    const r: Reservation = {
      ...base,
      total: price(product, duration, party, day, data.settings),
    };
    data.reservations.push(r);
    if (instructor) occupy(instructor.id, day, start, start + duration);
    if (status !== "Cancelled") data.payments.push(demoPayment(data, r, index));
  };
  for (let offset = -14; offset <= 45; offset++) {
    const day = shiftDate(date, offset);
    // Peak around the demo date, quieter further ahead.
    const fill =
      offset < -7 ? 0.55 : offset <= 3 ? 0.82 : offset <= 10 ? 0.6 : 0.12;
    for (const i of data.instructors) {
      const discipline = i.disciplines.includes("Ski") ? "Ski" : "Snowboard";
      for (const options of [morning, afternoon]) {
        if (random() > fill) continue;
        const [start, duration] =
          options[Math.floor(random() * options.length)];
        if (!free(i, day, start, start + duration)) continue;
        const locationId =
          i.locations[Math.floor(random() * i.locations.length)];
        add(day, offset, start, duration, i, locationId, discipline);
      }
    }
  }
  // Fresh bookings that still need an instructor today and in the next days.
  for (let n = 0; n < 36; n++) {
    const offset = n < 14 ? 0 : n < 26 ? 1 : 2;
    const [start, duration] = (n % 2 ? afternoon : morning)[n % 5];
    add(
      shiftDate(date, offset),
      offset,
      start,
      duration,
      null,
      data.settings.locations[n % 3].id,
      n % 5 === 4 ? "Snowboard" : "Ski",
    );
  }
  // A few desk refunds on the demo day (shortened lessons, bad weather).
  const refundable = data.payments.filter(
    (p) => p.businessDate === date && p.method !== "Simulated card",
  );
  for (let n = 0; n < Math.min(6, refundable.length); n++) {
    const original = refundable[(n * 29) % refundable.length];
    const cents = [1200, 2000, 1500, 3200, 1200, 4500][n];
    data.payments.push({
      id: "refund-demo-" + n,
      reservationId: original.reservationId,
      cents: -cents,
      kind: "Refund",
      method: n % 2 ? "Card" : "Cash",
      allocation: { gross: -cents, fee: 0, school: -cents, provider: "Desk" },
      at: date + "T" + String(9 + n).padStart(2, "0") + ":3" + n + ":00Z",
      businessDate: date,
      operator: deskStaff[n % deskStaff.length],
    });
  }
  data.nextNumber = number;
}

/** Services a Val Gardena school typically collects for partners. */
export const demoServices = (): AddOnService[] => [
  {
    id: "rental-adult",
    name: "Ski rental · adult",
    category: "Rental",
    price: 3500,
    provider: "Sport Rent Ortisei",
    active: true,
  },
  {
    id: "rental-child",
    name: "Ski rental · child",
    category: "Rental",
    price: 2200,
    provider: "Sport Rent Ortisei",
    active: true,
  },
  {
    id: "rental-board",
    name: "Snowboard rental",
    category: "Rental",
    price: 3800,
    provider: "Sport Rent Ortisei",
    active: true,
  },
  {
    id: "kinderland",
    name: "Kinderland half day",
    category: "Kindergarten",
    price: 4000,
    provider: "Kinderland Seceda",
    active: true,
  },
  {
    id: "shuttle",
    name: "Ski shuttle return",
    category: "Transport",
    price: 800,
    provider: "Val Gardena Shuttle",
    active: true,
  },
];

/**
 * A believable front desk for the demo day: rentals sold with lessons, a few
 * manual entries, money held on a customer's account, a discount, a corrected
 * payment method and yesterday's closed shifts.
 */
function addDemoCash(data: Snapshot, date: string) {
  const entries = (data.office.cashEntries ??= []);
  const at = (day: string, hour: number, minute: number) =>
    day +
    "T" +
    String(hour - 1).padStart(2, "0") +
    ":" +
    String(minute).padStart(2, "0") +
    ":00Z";
  const services = data.settings.services ?? [];
  const deskToday = data.payments.filter(
    (p) =>
      p.businessDate === date &&
      p.kind === "Payment" &&
      (p.method === "Cash" || p.method === "Card"),
  );
  // Rentals and kindergarten sold together with some of today's lessons.
  deskToday
    .filter((_, n) => n % 3 === 0)
    .slice(0, 14)
    .forEach((payment, n) => {
      const r = data.reservations.find((x) => x.id === payment.reservationId);
      if (!r) return;
      const service =
        r.discipline === "Snowboard"
          ? services[2]
          : services[n % 4 === 3 ? 3 : n % 2];
      const quantity = 1 + (n % 3 === 0 ? 1 : 0);
      r.extras = [
        {
          serviceId: service.id,
          name: service.name,
          category: service.category,
          provider: service.provider,
          cents: service.price,
          quantity,
        },
      ];
      entries.push({
        id: "extra-demo-" + n,
        kind: "Third-party",
        cents: service.price * quantity,
        method: payment.method as DeskMethod,
        description: (quantity > 1 ? quantity + " x " : "") + service.name,
        customerId: r.customerId,
        reservationId: r.id,
        serviceId: service.id,
        provider: service.provider,
        at: payment.at,
        businessDate: date,
        operator: payment.operator ?? deskStaff[0],
      });
    });
  // A discounted lesson, with the reason written down.
  const discounted = deskToday.find((p) => {
    const r = data.reservations.find((x) => x.id === p.reservationId);
    return r && !r.courseId && r.total >= 10000;
  });
  if (discounted) {
    const r = data.reservations.find((x) => x.id === discounted.reservationId)!;
    r.discount = {
      cents: 1500,
      reason: "Returning family, director approved",
      listPrice: r.total,
    };
    r.total -= 1500;
    discounted.cents -= 1500;
    if (discounted.allocation)
      discounted.allocation = {
        ...discounted.allocation,
        gross: discounted.allocation.gross - 1500,
        school: discounted.allocation.school - 1500,
      };
  }
  // The card terminal failed: corrected to cash a few minutes later.
  const corrected = deskToday.find(
    (p) => p.method === "Card" && p !== discounted,
  );
  if (corrected) {
    corrected.method = "Cash";
    corrected.changes = [
      {
        at: new Date(
          new Date(corrected.at).getTime() + 4 * 60000,
        ).toISOString(),
        operator: corrected.operator ?? deskStaff[0],
        from: "Card",
        to: "Cash",
      },
    ];
  }
  // Money left on account for a family's lessons later in the week.
  const family = data.customers[3];
  entries.push(
    {
      id: "credit-demo-1",
      kind: "Account credit",
      cents: 50000,
      method: "Cash",
      description: "Family lessons later this week",
      customerId: family.id,
      at: at(shiftDate(date, -2), 9, 12),
      businessDate: shiftDate(date, -2),
      operator: deskStaff[1],
    },
    {
      id: "credit-demo-2",
      kind: "Credit return",
      cents: -10000,
      method: "Bank transfer",
      description: "Part returned at the guest's request",
      customerId: family.id,
      at: at(date, 9, 41),
      businessDate: date,
      operator: deskStaff[1],
    },
    {
      id: "cash-demo-1",
      kind: "Cash entry",
      cents: 500,
      method: "Cash",
      description: "School beanie",
      at: at(date, 10, 5),
      businessDate: date,
      operator: deskStaff[0],
    },
    {
      id: "cash-demo-2",
      kind: "Cash entry",
      cents: -1850,
      method: "Cash",
      description: "Printer paper and tickets",
      at: at(date, 11, 20),
      businessDate: date,
      operator: deskStaff[2],
    },
    {
      id: "shuttle-demo-1",
      kind: "Third-party",
      cents: 1600,
      method: "Cash",
      description: "2 x Ski shuttle return",
      serviceId: services[4].id,
      provider: services[4].provider,
      at: at(date, 12, 2),
      businessDate: date,
      operator: deskStaff[2],
    },
  );
  // Yesterday each receptionist counted their drawer and closed the shift.
  const yesterday = shiftDate(date, -1);
  data.office.shiftCloses = deskStaff.map((operator, n) => {
    const { expected } = shiftSummary(data, operator, yesterday);
    const counted = { ...expected };
    if (n === 2) counted.Cash -= 500;
    return {
      id: "shift-demo-" + n,
      operator,
      businessDate: yesterday,
      closedAt: at(yesterday, 18, 10 + n * 7),
      closedBy: operator,
      expected,
      counted,
      note: n === 2 ? "€5 short, change given twice to one guest" : "",
    };
  });
}

/** A few paid duties on the demo day, only on hours that are still free. */
function addDemoDuties(data: Snapshot, date: string) {
  const duties = [
    ["School duty", "Papers to the accountant", 810, 900],
    ["Field work", "Set up the kids' area", 540, 630],
    ["Course duty", "Race timing", 900, 960],
    ["Ski club", "Ski Club Gardena", 840, 960],
  ] as const;
  let next = 0;
  for (const instructor of data.instructors.slice(18)) {
    if (next >= duties.length) break;
    const [kind, reason, start, end] = duties[next];
    const busy =
      instructor.blocks.some((b) => b.date === date) ||
      assignments(data, instructor.id, date).some(
        (a) => a.start < end && start < a.start + a.duration,
      );
    if (busy) continue;
    instructor.blocks.push({
      id: "duty-demo-" + next,
      date,
      start,
      end,
      kind,
      reason,
      rate: instructor.hourlyRate,
    });
    next++;
  }
}
