import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import type { BookingInput, Snapshot } from "../lib/model";
import { recommendations } from "../lib/rules";

test.beforeEach(async ({ page, request }) => {
  const results = await Promise.all(
    [page.request, request].map((client) =>
      client.post("/api/session", { data: { demoRole: "owner" } }),
    ),
  );
  expect(results.every((r) => r.ok())).toBeTruthy();
});

test("customer pays in full, admin assigns an instructor and checks the receipt", async ({
  page,
  request,
}) => {
  await page.goto("/storefront");
  const lesson = page.getByRole("article").filter({
    has: page.getByRole("heading", {
      name: "Private ski lesson",
      exact: true,
    }),
  });
  await lesson.getByRole("button", { name: "View availability" }).click();
  const checkout = page.getByRole("dialog");
  // Step 1: the lesson, priced as it is shaped.
  await expect(checkout.getByRole("radio", { name: /^2 h €/ })).toBeChecked();
  await expect(checkout.locator(".bk-total")).toContainText("€131.50");
  await checkout.getByRole("button", { name: "Continue" }).click();
  // Step 2: a calendar of days with room, then the day's start times.
  await expect(
    checkout.getByRole("button", { name: "Tuesday 26 January" }),
  ).toContainText("€130");
  await checkout.getByRole("button", { name: "Tuesday 26 January" }).click();
  await checkout.getByRole("button", { name: "09:00", exact: true }).click();
  await checkout.getByRole("button", { name: "Continue" }).click();
  await checkout.getByLabel("First name").fill("Dana");
  await checkout.getByLabel("Surname").fill("Browser Ski");
  await checkout.getByLabel("Sex").selectOption("Female");
  await checkout.getByRole("button", { name: "Continue" }).click();
  await checkout.getByLabel("First name").fill("Dana");
  await checkout.getByLabel("Surname").fill("Booking");
  await checkout.getByLabel("Email address").fill("dana-browser@example.com");
  await checkout.getByLabel("Phone number").fill("+39 340 555 0198");
  await checkout.getByLabel("Codice fiscale").fill("DNAGST80A01H501X");
  await checkout.getByLabel("Simulated payment outcome").selectOption("fail");
  await checkout.getByRole("button", { name: "Pay €131.50" }).click();
  await expect(checkout.getByRole("alert")).toContainText("declined");
  await checkout
    .getByLabel("Simulated payment outcome")
    .selectOption("success");
  await checkout.getByRole("button", { name: "Pay €131.50" }).click();
  const voucher = page.getByRole("dialog", { name: "Reservation received" });
  await expect(voucher).toContainText("Dana Browser Ski");
  await expect(voucher).toContainText("€131.50 paid");
  const voucherUrl = await voucher
    .getByRole("link", { name: "Open voucher" })
    .getAttribute("href");
  expect(voucherUrl).toMatch(/^\/voucher\//);
  expect((await request.get(voucherUrl!)).ok()).toBeTruthy();
  await page.goto("/?view=reservations");
  await page.getByPlaceholder("Search name, ID or email…").fill("Dana Booking");
  await page.getByRole("button", { name: /Dana Booking/ }).click();
  const booking = page.getByRole("dialog", { name: /Dana Booking/ });
  await booking.getByRole("button", { name: "Details", exact: true }).click();
  await expect(booking.getByLabel("Sex")).toHaveValue("Female");
  await booking
    .getByRole("button", { name: "Assignment", exact: true })
    .click();
  await expect(
    booking.getByRole("heading", { name: "Smart assignment" }),
  ).toBeVisible();
  await expect(
    booking.getByRole("button", { name: "Assign", exact: true }),
  ).toHaveCount(3);
  await booking
    .getByRole("button", { name: "Assign", exact: true })
    .first()
    .click();
  await expect(booking.getByText("Needs an instructor")).toHaveCount(0);
  await booking.getByRole("button", { name: "Payments", exact: true }).click();
  await expect(
    booking.locator(".badge").getByText("Paid", { exact: true }),
  ).toBeVisible();
  const receipt = await request.get(
    voucherUrl!.replace("/voucher/", "/receipt/"),
  );
  expect(receipt.ok()).toBeTruthy();
  expect(await receipt.text()).toContain("Net customer payment");
  await page.reload();
  await page.getByPlaceholder("Search name, ID or email…").fill("Dana Booking");
  await expect(
    page
      .getByRole("table")
      .getByRole("columnheader", { name: "Payment", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: /Dana Booking/ }).click();
  await expect(
    page
      .getByRole("dialog")
      .locator(".badge")
      .getByText("Paid", { exact: true }),
  ).toBeVisible();
});

test("planner opens a telephone reservation and customers are paginated", async ({
  page,
  request,
}) => {
  const initial: Snapshot = (await (await request.get("/api/school")).json())
    .snapshot;
  await page.goto("/?view=planner");
  await expect(page.locator(".planner-grid .plan-row")).toHaveCount(30);
  const date = initial.settings.demoDate;
  const instructor = initial.instructors[0];
  const query = new URLSearchParams({
    view: "slots",
    productId: initial.products[0].id,
    date,
    duration: "60",
    locationId: instructor.locations[0],
    preferredInstructorId: instructor.id,
  });
  const quotes: { start: number; preferredAvailable: boolean }[] = await (
    await request.get("/api/school?" + query)
  ).json();
  const slot = quotes.find((q) => q.preferredAvailable)!;
  const cell = page.locator(
    '.planner-grid button[data-instructor="' +
      instructor.id +
      '"][data-start="' +
      slot.start +
      '"]',
  );
  await cell.click();
  const booking = page.getByRole("dialog", { name: "New reservation" });
  await expect(booking.getByLabel("Booking source")).toHaveValue("Telephone");
  await expect(booking.locator("select[name=instructor]")).not.toHaveValue("");
  await booking.getByLabel("Duration", { exact: true }).selectOption("60");
  await booking
    .getByLabel("First name", { exact: true })
    .first()
    .fill("Telephone");
  await booking.getByLabel("Surname", { exact: true }).first().fill("Guest");
  await booking.getByLabel("Codice fiscale").fill("TSTGST80A01H501X");
  await booking.getByLabel("Email").fill("telephone-test@example.com");
  await booking.getByLabel("Phone").fill("+39 340 555 0142");
  await booking
    .getByLabel("First name", { exact: true })
    .last()
    .fill("Telephone");
  await booking
    .getByLabel("Surname", { exact: true })
    .last()
    .fill("Participant");
  await booking.getByLabel("Sex").selectOption("Male");
  await booking.getByLabel("Full payment collected").selectOption("Cash");
  await booking.getByRole("button", { name: "Create reservation" }).click();
  const details = page.getByRole("dialog", {
    name: /^SO-\d+ · Telephone Guest$/,
  });
  await expect(details).toContainText("Telephone");
  const current: Snapshot = (await (await request.get("/api/school")).json())
    .snapshot;
  expect(current.reservations[0]).toMatchObject({
    source: "Telephone",
    instructorId: instructor.id,
    date,
    start: slot.start,
    duration: 60,
  });
  await details.getByRole("button", { name: "Close", exact: true }).click();
  await page
    .locator(".lesson-main")
    .filter({ hasText: "Telephone Guest" })
    .click();
  const contact = details.getByRole("region", { name: "Booking contact" });
  await expect(
    contact.getByRole("link", { name: "Call +39 340 555 0142" }),
  ).toHaveAttribute("href", "tel:+393405550142");
  await expect(
    contact.getByRole("link", { name: "Email telephone-test@example.com" }),
  ).toHaveAttribute("href", "mailto:telephone-test@example.com");
  await expect(contact).toContainText("TSTGST80A01H501X");
  const openProfile = contact.getByRole("button", {
    name: "Open customer profile",
  });
  await openProfile.click();
  const profile = page.getByRole("dialog", {
    name: "Telephone Guest",
    exact: true,
  });
  await expect(profile.getByLabel("Phone")).toHaveValue("+39 340 555 0142");
  await profile.getByLabel("Phone").fill("+39 340 555 0143");
  await profile.getByRole("button", { name: "Save customer" }).click();
  await expect(profile).toHaveCount(0);
  await expect(openProfile).toBeFocused();
  await expect(contact).toContainText(
    "differ from the current customer profile",
  );
  await expect(page).toHaveURL(/\?view=planner$/);
  await details.getByRole("button", { name: "Close", exact: true }).click();

  const group = initial.courses.find(
    (course) => course.instructorId && course.sessions[0].date === date,
  )!;
  await page
    .locator(".lesson-main")
    .filter({ hasText: group.name })
    .first()
    .click();
  const roster = page.getByRole("dialog", { name: group.name, exact: true });
  await expect(
    roster.getByRole("button", { name: "Participant roster" }),
  ).toHaveClass("selected");
  await roster.locator(".mini-row").first().click();
  const enrollment = page.getByRole("dialog", { name: /^PS-\d+ · / });
  await expect(
    enrollment.getByRole("region", { name: "Booking contact" }),
  ).toBeVisible();
  await enrollment.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Week", exact: true }).click();
  await expect(page.locator(".day-head")).toHaveCount(7);
  await page.getByRole("link", { name: "Customers", exact: true }).click();
  await expect(page.locator("tbody tr")).toHaveCount(20);
  await expect(page.locator(".pager")).toContainText(/of 50[0-2]/);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.locator(".pager")).toContainText("21–40");
  await page.getByPlaceholder("Search customers…").fill("guest500@example.com");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await page.getByRole("button", { name: /guest500@example.com/ }).click();
  await expect(page.getByRole("dialog")).toContainText("guest500@example.com");
});

test("concurrent storefront requests cannot both purchase a group's last seat", async ({
  request,
}) => {
  const result = await request.get("/api/school");
  const { snapshot: s }: { snapshot: Snapshot } = await result.json();
  const sample = s.courses[0];
  const course = {
    ...sample,
    id: "concurrent-test",
    name: "Limited children’s group",
    min: 1,
    max: 1,
    instructorId: null,
    sessions: [
      {
        id: "test-session",
        date: s.settings.demoDate,
        start: 600,
        duration: 120,
      },
    ],
  };
  expect(
    (
      await request.post("/api/school", { data: { type: "course", course } })
    ).ok(),
  ).toBeTruthy();
  const data: Omit<BookingInput, "source"> = {
    courseId: course.id,
    date: s.settings.demoDate,
    start: 600,
    duration: 120,
    locationId: course.locationId,
    customer: {
      name: "Group Parent",
      email: "group-parent@example.com",
      phone: "+390471500555",
      taxCode: "GRPPRN80A01H501X",
      language: "en",
    },
    participants: [
      { name: "Young Skier", age: 7, level: "Beginner", language: "en" },
    ],
    checkout: "Full",
  };
  const outcomes = await Promise.all(
    [1, 2].map(() =>
      request.post("/api/school?view=public", {
        data,
        headers: { "Idempotency-Key": randomUUID() },
      }),
    ),
  );
  expect(outcomes.map((r) => r.status()).sort()).toEqual([200, 409]);
  const state: Snapshot = (await (await request.get("/api/school")).json())
    .snapshot;
  expect(
    state.reservations.filter((r) => r.courseId === course.id),
  ).toHaveLength(1);
});

test("a storefront cart books every lesson together, or none of them", async ({
  request,
}) => {
  const { snapshot: s }: { snapshot: Snapshot } = await (
    await request.get("/api/school")
  ).json();
  const product = s.products.find((p) => p.discipline === "Ski")!;
  const lesson = (start: number): Omit<BookingInput, "source"> => ({
    productId: product.id,
    date: "2027-02-02",
    start,
    duration: 60,
    locationId: s.settings.locations[0].id,
    customer: {
      name: "Cart Payer",
      email: "cart-payer@example.com",
      phone: "+390471500777",
      taxCode: "CRTPYR80A01H501X",
      language: "en",
    },
    participants: [
      { name: "Cart Skier", age: 30, level: "Beginner", language: "en" },
    ],
    checkout: "Full",
  });
  const post = (cart: Omit<BookingInput, "source">[]) =>
    request.post("/api/school?view=public", {
      data: { cart },
      headers: { "Idempotency-Key": randomUUID() },
    });
  const count = async () => {
    const state: Snapshot = (await (await request.get("/api/school")).json())
      .snapshot;
    const payer = state.customers.find(
      (c) => c.email === "cart-payer@example.com",
    );
    return state.reservations.filter((r) => r.customerId === payer?.id).length;
  };
  // A start outside opening hours fails, and takes the valid lesson with it.
  expect((await post([lesson(600), lesson(60)])).ok()).toBeFalsy();
  expect(await count()).toBe(0);
  const paid = await post([lesson(600), lesson(840)]);
  expect(paid.ok(), await paid.text()).toBeTruthy();
  expect((await paid.json()).vouchers).toHaveLength(2);
  expect(await count()).toBe(2);
});

test("weekly planner remains navigable with 50 instructors", async ({
  page,
  request,
}) => {
  const state: Snapshot = (await (await request.get("/api/school")).json())
    .snapshot;
  const template = state.instructors[0];
  for (let n = 1; n <= 20; n++) {
    const instructor = {
      ...template,
      id: "scale-" + n,
      name: "Scale Instructor " + n,
      email: "scale-" + n + "@example.com",
      blocks: [],
    };
    expect(
      (
        await request.post("/api/school", {
          data: { type: "instructor", instructor },
        })
      ).ok(),
    ).toBeTruthy();
  }
  await page.goto("/?view=planner");
  await expect(page.locator(".plan-row")).toHaveCount(50);
  await page.getByRole("button", { name: "Week", exact: true }).click();
  await expect(page.locator(".day-head")).toHaveCount(7);
  await page
    .getByPlaceholder("Search instructors…")
    .fill("Scale Instructor 20");
  await expect(page.locator(".plan-row")).toHaveCount(1);
  await expect(page.locator(".plan-instructor")).toContainText(
    "Scale Instructor 20",
  );
});

test("day and week timelines scroll to the last slot with a visible range", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 850 });
  await page.goto("/?view=planner");
  const grid = page.getByRole("region", { name: "Instructor calendar" });
  const label = page.locator(".planner-time-label");
  const scroll = () => grid.evaluate((element) => element.scrollLeft);
  const atEnd = () =>
    grid.evaluate(
      (element) =>
        element.scrollLeft >= element.scrollWidth - element.clientWidth - 1,
    );
  const fit = page.getByRole("button", { name: "Fit day" });
  await expect(fit).toHaveAttribute("aria-pressed", "true");
  await expect(grid).toBeVisible();
  // The calendar scrolls with its own scrollbar; no separate slider.
  await expect(page.getByRole("slider")).toHaveCount(0);
  await expect(label).toHaveText("09:00–16:30 visible");

  await page.getByRole("button", { name: "Larger slots" }).click();
  await grid.focus();
  await grid.press("End");
  await expect.poll(scroll).toBeGreaterThan(0);
  await expect.poll(atEnd).toBe(true);
  await expect(label).toHaveText(/16:30 visible$/);

  await fit.click();
  await page.setViewportSize({ width: 390, height: 844 });
  const instructor = page.locator(".plan-head.instructor-sticky");
  const pinnedBefore = (await instructor.boundingBox())!.x;
  await grid.focus();
  await grid.press("End");
  await expect.poll(atEnd).toBe(true);
  expect(
    Math.abs((await instructor.boundingBox())!.x - pinnedBefore),
  ).toBeLessThan(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await grid.press("Home");
  await expect.poll(scroll).toBe(0);

  await page.getByRole("button", { name: "Week", exact: true }).click();
  await expect(page.locator(".day-head")).toHaveCount(7);
  await grid.focus();
  await grid.press("End");
  await expect.poll(atEnd).toBe(true);
  await expect(label).toHaveText(/Sun.*24.*Jan/);
});

test("Ski Pilot keeps chats and meet-up pins scoped to the current assignment", async ({
  browser,
  request,
}) => {
  const s: Snapshot = (await (await request.get("/api/school")).json())
    .snapshot;
  const date = "2027-01-27";
  const product = s.products[0];
  const location = s.settings.locations[0];
  const result = await request.post("/api/school?view=public", {
    data: {
      productId: product.id,
      date,
      start: 600,
      duration: 60,
      locationId: location.id,
      participants: [
        { name: "Pilot Student", age: 28, level: "Beginner", language: "en" },
      ],
      customer: {
        name: "Pilot Guest",
        email: "pilot-guest@example.com",
        phone: "",
        taxCode: "PLTGST80A01H501X",
        language: "en",
      },
      checkout: "Full",
    },
  });
  expect(result.ok()).toBeTruthy();
  const {
    voucher: { id, token },
  } = await result.json();
  const state: Snapshot = (await (await request.get("/api/school")).json())
    .snapshot;
  const r = state.reservations.find((x) => x.id === id)!;
  const [one, two] = recommendations(state, r)
    .slice(0, 2)
    .map((x) => x.instructor);
  const assign = (instructorId: string) =>
    request.post("/api/school", {
      data: {
        type: "schedule",
        id,
        date,
        start: 600,
        duration: 60,
        instructorId,
      },
    });
  expect((await assign(one.id)).ok()).toBeTruthy();
  const anonymous = await browser.newContext({
    baseURL: "http://localhost:3101",
  });
  const first = await browser.newContext({ baseURL: "http://localhost:3101" });
  const second = await browser.newContext({ baseURL: "http://localhost:3101" });
  try {
    expect((await anonymous.request.get("/api/school")).status()).toBe(401);
    for (const [context, instructor] of [
      [first, one],
      [second, two],
    ] as const) {
      expect(
        (
          await context.request.post("/api/session", {
            data: { demoRole: "instructor", instructorId: instructor.id },
          })
        ).ok(),
      ).toBeTruthy();
    }
    expect((await first.request.get("/api/school")).status()).toBe(403);
    const instructorPage = await first.newPage();
    await instructorPage.setViewportSize({ width: 390, height: 844 });
    await instructorPage.goto("/instructor");
    await expect(
      instructorPage.getByText("Ski Pilot", { exact: true }),
    ).toBeVisible();
    const dock = instructorPage.getByRole("navigation", {
      name: "Instructor workspace",
    });
    await expect(
      dock.getByRole("button", { name: "Home", exact: true }),
    ).toHaveAttribute("aria-current", "page");
    const dockBox = await dock.boundingBox();
    expect(dockBox?.y).toBeGreaterThan(740);
    expect(dockBox?.width).toBeGreaterThan(320);
    expect(dockBox?.width).toBeLessThan(390);
    await expect(
      instructorPage.getByRole("heading", { name: "Today’s lessons" }),
    ).toBeVisible();
    const wednesday = instructorPage.getByRole("button", {
      name: /Wednesday.*20.*January/,
    });
    // The phone home screen shows the week strip as glass day buttons.
    await expect(wednesday).toBeVisible();
    await expect(
      instructorPage.locator(".pilot-lesson-icon").first(),
    ).toBeHidden();
    await instructorPage.getByRole("button", { name: "Full calendar" }).click();
    await expect(
      dock.getByRole("button", { name: "Calendar", exact: true }),
    ).toHaveAttribute("aria-current", "page");
    await wednesday.click();
    await expect(
      instructorPage.getByRole("heading", { name: /Wednesday.*20.*January/ }),
    ).toBeVisible();
    await instructorPage
      .getByRole("button", { name: "Today", exact: true })
      .click();
    await expect(
      instructorPage.getByRole("heading", { name: /Tuesday.*19.*January/ }),
    ).toBeVisible();
    await dock.getByRole("button", { name: "Profile", exact: true }).click();
    await expect(
      instructorPage.getByRole("heading", { name: one.name, exact: true }),
    ).toBeVisible();
    await expect(
      instructorPage.getByRole("button", { name: "Sign out" }),
    ).toBeVisible();
    const a = await first.request.get("/api/pilot?date=" + date);
    const b = await second.request.get(
      "/api/pilot?date=" + date + "&instructorId=" + one.id,
    );
    expect(
      (await a.json()).lessons.some((l: { id: string }) => l.id === id),
    ).toBeTruthy();
    expect(
      (await b.json()).lessons.some((l: { id: string }) => l.id === id),
    ).toBeFalsy();
    const rosterLesson = (
      await (await first.request.get("/api/pilot?date=" + date)).json()
    ).lessons.find((lesson: { id: string }) => lesson.id === id);
    const participant = rosterLesson.parties[0].people[0];
    const attendance = {
      reservationId: id,
      sessionId: id,
      participantId: participant.id,
      date,
      start: 600,
      absent: true,
    };
    expect(
      (await second.request.patch("/api/pilot", { data: attendance })).status(),
    ).toBe(404);
    await dock.getByRole("button", { name: "Calendar", exact: true }).click();
    for (let day = 0; day < 8; day++) {
      await instructorPage.getByRole("button", { name: "Next day" }).click();
    }
    const lessonCard = instructorPage.locator(".pilot-lesson").filter({
      has: instructorPage.locator(".pilot-start strong", {
        hasText: /^10:00$/,
      }),
    });
    await lessonCard
      .getByRole("button", { name: /Private ski lesson/ })
      .click();
    await lessonCard
      .getByRole("button", { name: "Mark absent for " + participant.name })
      .click();
    await expect(
      lessonCard.getByRole("button", {
        name: "Clear absence for " + participant.name,
      }),
    ).toBeVisible();
    const roster = (
      await (await first.request.get("/api/pilot?date=" + date)).json()
    ).lessons.find((lesson: { id: string }) => lesson.id === id);
    expect(roster.parties[0].people[0].absent).toBe(true);
    expect((await second.request.get("/api/pilot?thread=" + id)).status()).toBe(
      404,
    );
    expect(
      (
        await anonymous.request.post("/api/guest", {
          data: {
            type: "message",
            token,
            id: randomUUID(),
            text: "Meet at the blue flag?",
          },
        })
      ).ok(),
    ).toBeTruthy();
    await instructorPage
      .getByRole("button", { name: "Chats", exact: true })
      .click();
    await instructorPage.getByRole("button", { name: /Pilot Guest/ }).click();
    const list = instructorPage.getByRole("region", {
      name: "Student conversations",
    });
    await expect(list).toBeHidden();
    await instructorPage
      .getByRole("button", { name: "All chats", exact: true })
      .click();
    await expect(list).toBeVisible();
    await instructorPage.getByRole("button", { name: /Pilot Guest/ }).click();
    await expect(
      instructorPage.getByText("Meet at the blue flag?", { exact: true }),
    ).toBeVisible();
    await instructorPage
      .getByRole("textbox", { name: "Message" })
      .fill("Yes, I’ll meet you there.");
    await instructorPage.getByRole("button", { name: "Send message" }).click();
    await expect(
      instructorPage.getByText("Yes, I’ll meet you there.", { exact: true }),
    ).toBeVisible();
    expect(
      (
        await anonymous.request.post("/api/guest", {
          data: { type: "details", token, phone: "+39 345 500 2222" },
        })
      ).ok(),
    ).toBeTruthy();
    const pilotMap = "/api/meetup?booking=" + id;
    const guestMap = "/api/meetup?token=" + token;
    expect((await anonymous.request.get(pilotMap)).status()).toBe(401);
    expect((await request.get(pilotMap)).status()).toBe(401);
    expect((await second.request.get(pilotMap)).status()).toBe(404);
    expect(
      (await anonymous.request.get("/api/meetup?token=invalid-token")).status(),
    ).toBe(404);

    const guestPage = await anonymous.newPage();
    await guestPage.setViewportSize({ width: 390, height: 844 });
    await guestPage.goto("/voucher/" + token);
    await guestPage
      .getByRole("button", { name: /Message.*Meet-up map/ })
      .click();
    await guestPage
      .getByRole("button", { name: "Meet-up map", exact: true })
      .click();
    await instructorPage
      .getByRole("button", { name: "Meet-up map", exact: true })
      .click();
    await expect(
      guestPage.getByText("You haven’t started sharing"),
    ).toBeVisible();
    await guestPage
      .getByRole("button", { name: "Share demo location" })
      .click();
    await expect(guestPage.getByText("Your location shared")).toBeVisible();
    await expect(
      instructorPage.getByText("Pilot Guest is sharing"),
    ).toBeVisible({ timeout: 11_000 });
    await instructorPage
      .getByRole("button", { name: "Share demo location" })
      .click();
    await expect(
      instructorPage.getByText("Your location shared"),
    ).toBeVisible();
    await expect(
      guestPage.getByText(one.name + " is sharing", { exact: true }),
    ).toBeVisible({ timeout: 11_000 });
    await expect(
      guestPage.locator(".leaflet-overlay-pane svg path"),
    ).toHaveCount(2);
    await expect(
      guestPage.getByRole("button", { name: "Center on pins" }),
    ).toBeVisible();
    await guestPage.getByRole("button", { name: "Stop sharing" }).click();
    await expect(
      guestPage.getByText("You haven’t started sharing"),
    ).toBeVisible();
    expect((await (await first.request.get(pilotMap)).json()).other).toBeNull();
    const ownerState = await (await request.get("/api/school")).json();
    expect(ownerState.snapshot.office.meetupLocations).toEqual([]);

    await guestPage
      .getByRole("button", { name: "Share demo location" })
      .click();
    await expect(guestPage.getByText("Your location shared")).toBeVisible();
    const absence = await request.post("/api/school", {
      data: {
        type: "absence",
        instructorId: one.id,
        block: {
          id: randomUUID(),
          date,
          start: 600,
          end: 660,
          reason: "Sick day",
        },
      },
    });
    expect(absence.ok()).toBeTruthy();
    expect((await assign(two.id)).ok()).toBeTruthy();
    expect((await first.request.get(pilotMap)).status()).toBe(404);
    await expect(
      guestPage.getByText(two.name + " hasn’t started sharing"),
    ).toBeVisible({ timeout: 11_000 });
    const reassigned = await (await second.request.get(pilotMap)).json();
    expect(reassigned).toMatchObject({
      own: null,
      other: null,
      instructorId: two.id,
    });
    expect(
      (
        await anonymous.request.post(guestMap, {
          data: {
            action: "share",
            shareId: randomUUID(),
            instructorId: one.id,
          },
        })
      ).status(),
    ).toBe(404);

    expect((await first.request.get("/api/pilot?thread=" + id)).status()).toBe(
      404,
    );
    expect(
      (await (await second.request.get("/api/pilot?thread=" + id)).json())
        .items,
    ).toEqual([]);
    expect((await request.post("/api/jobs/notifications")).ok()).toBeTruthy();
  } finally {
    await Promise.all([anonymous.close(), first.close(), second.close()]);
  }
});

test("owner stores an invoice record and exports its reconciliation details", async ({
  page,
}) => {
  await page.goto("/?view=finance");
  await page.getByRole("button", { name: "Invoices", exact: true }).click();
  await page.getByRole("button", { name: "Add invoice record" }).click();
  const drawer = page.getByRole("dialog");
  await drawer.getByLabel("Invoice number").fill("2027/42");
  await drawer.getByLabel("Customer or business").fill("Demo Accountant");
  await drawer.getByLabel("Codice fiscale").fill("TSTGST80A01H501X");
  await drawer.getByLabel("Invoice total").fill("131.50");
  await drawer.getByLabel("VAT amount").fill("0");
  await drawer.getByLabel("SdI reference").fill("DEMO-SDI-42");
  await drawer.getByLabel("Invoice status").selectOption("Accepted");
  await drawer.getByRole("button", { name: "Save invoice record" }).click();
  await expect(page.getByRole("table").getByText("DEMO-SDI-42")).toBeVisible();
  const event = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export invoices" }).click();
  expect((await event).suggestedFilename()).toBe("skioffice-invoices.csv");
});

test("Italian and German are shared across office, Ski Pilot, sign-in and guest pages", async ({
  page,
  request,
}) => {
  const staff: Snapshot = (await (await request.get("/api/school")).json())
    .snapshot;
  const anna = staff.instructors.find(
    (instructor) => instructor.name === "Anna Pichler",
  )!;
  await page.goto("/");
  await page.getByRole("combobox", { name: "App language" }).selectOption("it");
  await expect(page.locator("html")).toHaveAttribute("lang", "it");
  const mainNav = page.getByRole("navigation", { name: "Menu principale" });
  await mainNav.getByRole("link", { name: "Calendario", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Calendario", exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("combobox", { name: "Lingua dell’app" }),
  ).toHaveValue("it");

  await mainNav
    .getByRole("link", { name: "Impostazioni", exact: true })
    .click();
  await page
    .getByRole("combobox", { name: "Lingua dell’app" })
    .selectOption("de");
  await page
    .getByRole("navigation", { name: "Hauptnavigation" })
    .getByRole("link", { name: "Finanzen", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Finanzen", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Rechnungen", exact: true }),
  ).toBeVisible();
  await page.goto("/voucher/demo-1024");
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  await expect(
    page.getByRole("heading", { name: "Buchungsbeleg", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Drucken / als PDF speichern" }),
  ).toBeVisible();
  await page.goto("/receipt/demo-1024");
  await expect(
    page.getByRole("heading", { name: "Zahlungsbeleg", exact: true }),
  ).toBeVisible();

  expect(
    (
      await page.request.post("/api/session", {
        data: { demoRole: "instructor", instructorId: anna.id },
      })
    ).ok(),
  ).toBeTruthy();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/instructor");
  await expect(
    page.getByRole("heading", { name: "Heutiger Unterricht", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Profil", exact: true }).click();
  await page.getByRole("combobox", { name: "App-Sprache" }).selectOption("it");
  await page.getByRole("button", { name: "Home", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Lezioni di oggi", exact: true }),
  ).toBeVisible();
  await page.goto("/storefront");
  await expect(
    page.getByRole("heading", { name: "Lezioni di sci e snowboard" }),
  ).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: "Lingua dell’app" }),
  ).toHaveValue("it");
  await page.request.delete("/api/session");
  await page.goto("/login?workspace=pilot");
  await expect(
    page.getByRole("button", { name: "Apri la demo maestri" }),
  ).toBeVisible();
});

test("office checks in a paid booking and Ski Pilot confirms delivered hours", async ({
  page,
  browser,
  request,
}) => {
  const { snapshot }: { snapshot: Snapshot } = await (
    await request.get("/api/school")
  ).json();
  const booking = snapshot.reservations.find(
    (r) =>
      r.date === snapshot.settings.demoDate &&
      !r.courseId &&
      r.instructorId &&
      r.status === "Confirmed" &&
      snapshot.payments.some(
        (p) => p.reservationId === r.id && p.cents === r.total,
      ),
  )!;
  expect(booking).toBeTruthy();
  await page.goto("/?view=planner");
  await page.getByRole("button", { name: "Check in", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Scan a voucher or enter its booking ID")
    .fill(booking.id);
  await dialog.getByRole("button", { name: "Check in", exact: true }).click();
  await expect(dialog.getByRole("status")).toContainText("Ticket checked in");
  const voucherImage = await request.get("/api/ticket?code=" + booking.id);
  expect(voucherImage.ok()).toBeTruthy();
  expect(voucherImage.headers()["content-type"]).toContain("image/png");

  const pilot = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  try {
    const auth = await pilot.request.post("/api/session", {
      data: { demoRole: "instructor", instructorId: booking.instructorId },
    });
    expect(auth.ok()).toBeTruthy();
    const mobile = await pilot.newPage();
    await mobile.goto("/instructor");
    const customer = snapshot.customers.find(
      (c) => c.id === booking.customerId,
    )!;
    const assigned = mobile
      .locator(".pilot-lesson")
      .filter({
        has: mobile.locator(".pilot-start strong", {
          hasText: new RegExp(
            "^" +
              String(Math.floor(booking.start / 60)).padStart(2, "0") +
              ":" +
              String(booking.start % 60).padStart(2, "0") +
              "$",
          ),
        }),
      })
      .first();
    await assigned.getByRole("button").first().click();
    await expect(
      assigned.getByText(customer.name, { exact: false }).first(),
    ).toBeVisible();
    await expect(
      assigned.getByText("Checked in", { exact: true }),
    ).toBeVisible();
    await assigned
      .getByRole("button", { name: "Mark lesson delivered" })
      .click();
    await expect(
      assigned.getByText("Completed", { exact: true }),
    ).toBeVisible();
    const current = await (await request.get("/api/school")).json();
    expect(current.snapshot.office.deliveries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          sessionId: booking.id,
          instructorId: booking.instructorId,
        }),
      ]),
    );
  } finally {
    await pilot.close();
  }
});

test("CSV import previews and commits a 500-customer file once", async ({
  request,
}) => {
  const fixture = [
    "Nome;Cognome;Email;Telefono;Codice Fiscale",
    ...Array.from(
      { length: 500 },
      (_, index) =>
        "Sample;Customer " + index + ";migration-" + index + "@example.com;;",
    ),
  ].join("\r\n");
  const initial = (await (await request.get("/api/school")).json()).snapshot
    .customers.length;
  const post = (commit: boolean) =>
    request.post("/api/migration/customers?commit=" + commit, {
      data: fixture,
      headers: { "Content-Type": "text/csv" },
    });
  expect(await (await post(false)).json()).toMatchObject({
    count: 500,
    duplicates: 0,
    invalid: 0,
  });
  expect(
    (await (await request.get("/api/school")).json()).snapshot.customers,
  ).toHaveLength(initial);
  expect(await (await post(true)).json()).toMatchObject({
    count: 500,
    duplicates: 0,
    invalid: 0,
  });
  expect(await (await post(true)).json()).toMatchObject({
    count: 0,
    duplicates: 500,
    invalid: 0,
  });
  expect(
    (await (await request.get("/api/school")).json()).snapshot.customers,
  ).toHaveLength(initial + 500);
});

test("instructor absence alerts the office, which assigns a ranked replacement", async ({
  page,
  browser,
  request,
  baseURL,
}) => {
  const before: Snapshot = (await (await request.get("/api/school")).json())
    .snapshot;
  const date = "2027-02-05";
  const booking = await request.post("/api/school?view=public", {
    data: {
      productId: before.products[0].id,
      date,
      start: 600,
      duration: 60,
      locationId: before.settings.locations[0].id,
      participants: [
        { name: "Weekend Skier", age: 35, level: "Beginner", language: "en" },
      ],
      customer: {
        name: "Replacement Test Guest",
        email: "replacement-test@example.com",
        phone: "+393405550125",
        taxCode: "ABSGST80A01H501X",
        language: "en",
      },
      checkout: "Full",
    },
  });
  expect(booking.ok()).toBeTruthy();
  const id: string = (await booking.json()).id;
  const school: Snapshot = (await (await request.get("/api/school")).json())
    .snapshot;
  const reservation = school.reservations.find((item) => item.id === id)!;
  const [first, second] = recommendations(school, reservation);
  expect(second).toBeTruthy();
  const assigned = await request.post("/api/school", {
    data: {
      type: "schedule",
      id,
      date,
      start: 600,
      duration: 60,
      instructorId: first.instructor.id,
    },
  });
  expect(assigned.ok()).toBeTruthy();
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  try {
    await page.goto("/?view=planner");
    const inbox = page.getByRole("button", {
      name: "Recent activity",
      exact: true,
    });
    await expect(inbox).toBeVisible();
    const auth = await context.request.post("/api/session", {
      data: { demoRole: "instructor", instructorId: first.instructor.id },
    });
    expect(auth.ok()).toBeTruthy();
    const pilot = await context.newPage();
    await pilot.goto("/instructor");
    await pilot.getByRole("button", { name: "Profile", exact: true }).click();
    await pilot.getByRole("button", { name: "Report my absence" }).click();
    const form = pilot.getByRole("dialog", { name: "Report my absence" });
    await form.getByLabel("Date").fill(date);
    await form.getByLabel("Absence duration").selectOption("part");
    await form.getByLabel("Start").fill("09:30");
    await form.getByLabel("End").fill("11:30");
    await form.getByRole("button", { name: "Notify the office" }).click();
    await expect(pilot.getByRole("status")).toContainText(
      "The office has been notified.",
    );
    await expect(inbox).toHaveAccessibleDescription("1 new absence report", {
      timeout: 15000,
    });
    await inbox.click();
    const alerts = page.getByRole("region", {
      name: "Instructor absence reports",
    });
    const affected = alerts
      .getByRole("listitem")
      .filter({ hasText: "Replacement Test Guest" });
    await expect(affected).toBeVisible();
    const replacement = affected.getByLabel("Replacement instructor");
    const replacementId = await replacement.inputValue();
    expect(replacementId).toBeTruthy();
    expect(replacementId).not.toBe(first.instructor.id);
    await affected.getByRole("button", { name: "Assign replacement" }).click();
    await expect(
      alerts.getByText("No lessons need reassignment."),
    ).toBeVisible();
    await alerts.getByRole("button", { name: "Mark reviewed" }).click();
    await expect(inbox).not.toHaveAttribute("aria-describedby");

    const updated: Snapshot = (await (await request.get("/api/school")).json())
      .snapshot;
    expect(
      updated.reservations.find((item) => item.id === id)?.instructorId,
    ).toBe(replacementId);
    const ownSchedule = await (
      await context.request.get("/api/pilot?date=" + date)
    ).json();
    expect(ownSchedule.absent).toBeTruthy();
    expect(
      ownSchedule.lessons.some((item: { id: string }) => item.id === id),
    ).toBeFalsy();
  } finally {
    await context.close();
  }
});

test("daily takings register records who took each payment, filters and exports", async ({
  page,
  request,
}) => {
  const initial: Snapshot = (await (await request.get("/api/school")).json())
    .snapshot;
  const day = initial.settings.demoDate;
  const paid = initial.payments.find(
    (p) => p.businessDate === day && p.method === "Card" && p.cents > 0,
  )!;
  const refund = await request.post("/api/school", {
    data: {
      type: "payment",
      id: paid.reservationId,
      cents: 700,
      kind: "Refund",
      method: "Cash",
    },
  });
  expect(refund.ok()).toBeTruthy();
  const after: Snapshot = (await refund.json()).snapshot;
  const recorded = after.payments.find(
    (p) => p.reservationId === paid.reservationId && p.kind === "Refund",
  )!;
  expect(recorded.operator).toBe("Elena Demetz");

  await page.goto("/?view=finance");
  await expect(
    page.getByRole("button", { name: "Daily takings", exact: true }),
  ).toBeVisible();
  const totals = page.locator(".takings-totals");
  await expect(totals).toContainText("Total");
  await page.getByLabel("Type", { exact: true }).selectOption("Refund");
  const refundRow = page.locator("tr.takings-refund").filter({
    hasText: paid.reservationId,
  });
  await expect(refundRow).toContainText("Elena Demetz");
  await expect(refundRow).toContainText("−€7".replace("−", "-"));
  await page.getByLabel("Type", { exact: true }).selectOption("");
  await page.getByLabel("Payment method", { exact: true }).selectOption("Cash");
  const methods = page.locator(".takings-table tbody td:nth-child(3)");
  await expect(methods.first()).toContainText("Cash");
  expect(
    (await methods.allTextContents()).every((text) => text.startsWith("Cash")),
  ).toBeTruthy();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export to Excel" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("skioffice-takings-" + day + ".csv");
  const stream = await file.createReadStream();
  let text = "";
  for await (const chunk of stream) text += chunk;
  expect(text).toContain('"Time"');
  expect(text).toContain("Elena Demetz");
});

test("the cash desk records an entry and closes the shift against the count", async ({
  page,
}) => {
  await page.goto("/?view=cash");
  await expect(page.getByRole("heading", { name: "Cash desk" })).toBeVisible();
  await page.getByRole("button", { name: "Cash entry", exact: true }).click();
  const entry = page.getByRole("dialog", { name: "Cash entry" });
  await entry.getByLabel("Amount (€)").fill("12,50");
  await entry.getByLabel("Description").fill("School stickers");
  await entry.getByRole("button", { name: "Record", exact: true }).click();
  await expect(
    page.locator(".takings-manual").filter({ hasText: "School stickers" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Close shift" }).first().click();
  const close = page.getByRole("dialog", { name: "Close shift" });
  const cash = close.getByLabel("Counted · Cash");
  const expected = (await close
    .locator("tbody tr")
    .first()
    .locator("td")
    .nth(1)
    .textContent())!
    .replace(/[^0-9,.-]/g, "")
    .replace(/,/g, "");
  await cash.fill(expected);
  await expect(close.locator("tfoot, .dialog-actions")).toContainText("€0");
  await close.getByRole("button", { name: "Close shift" }).click();
  await expect(page.locator(".cash-closes")).toContainText("Balanced");
  await expect(page.locator(".cash-shift-head")).toContainText("0 records");
});

test("the planner blocks time, shows the course board and edits a block", async ({
  page,
}) => {
  await page.goto("/?view=planner");
  await page.getByRole("button", { name: "Block time" }).click();
  const dialog = page.getByRole("dialog", { name: "Block instructor time" });
  await dialog.getByLabel("Instructor").selectOption({ index: 1 });
  await dialog.getByLabel("Type of block").selectOption("Office");
  await dialog.getByLabel("From").fill("2027-02-08");
  await dialog.getByLabel("To", { exact: true }).fill("2027-02-12");
  await dialog.getByRole("button", { name: "Block time" }).click();
  await expect(dialog).toBeHidden();
  await page.getByLabel("Planner date").fill("2027-02-09");
  const block = page.locator(".lesson.block.office");
  await expect(block).toHaveCount(1);
  await block.locator(".lesson-main").click();
  const editor = page.getByRole("dialog", { name: "Edit block" });
  await editor.getByRole("button", { name: "Delete block" }).click();
  await expect(block).toHaveCount(0);

  await page.getByLabel("Planner date").fill("2027-01-19");
  await page
    .getByRole("group", { name: "Board" })
    .getByRole("button", { name: "Courses" })
    .click();
  await expect(
    page.getByRole("region", { name: "Course board" }),
  ).toContainText("Alpine Kids");
});

test("the desk sells two days in one sale with family details and one payment", async ({
  page,
  request,
}) => {
  await page.goto("/?view=planner");
  await page.getByRole("button", { name: "New booking" }).first().click();
  const form = page.getByRole("dialog", { name: "New reservation" });
  await form.getByLabel("Date", { exact: true }).fill("2027-02-15");
  await form.getByLabel("Start time").fill("10:00");
  await form.getByLabel("First name", { exact: true }).first().fill("Basket");
  await form.getByLabel("Surname", { exact: true }).first().fill("Parent");
  await form.getByLabel("Codice fiscale").fill("BSKPRN80A01H501X");
  await form.getByLabel("Email").fill("basket-parent@example.com");
  await form.getByLabel("Town").fill("Ortisei");
  await form.getByLabel("First name", { exact: true }).last().fill("Basket");
  await form.getByLabel("Surname", { exact: true }).last().fill("Child");
  await form.getByLabel("Year of birth").fill("2016");
  await form.getByLabel("Sex").selectOption("Female");
  await form.getByRole("button", { name: "Add and repeat next day" }).click();
  await expect(
    form.getByRole("list", { name: "Lessons in this sale" }),
  ).toContainText("10:00–12:00");
  await expect(form.getByLabel("Date", { exact: true })).toHaveValue(
    "2027-02-16",
  );
  await form.getByLabel("Full payment collected").selectOption("Cash");
  await form.getByRole("button", { name: "Create reservation" }).click();
  await expect(form).toBeHidden();
  const snapshot: Snapshot = (await (await request.get("/api/school")).json())
    .snapshot;
  const customer = snapshot.customers.find(
    (c) => c.email === "basket-parent@example.com",
  )!;
  const sold = snapshot.reservations.filter(
    (r) => r.customerId === customer.id,
  );
  expect(sold.map((r) => r.date).sort()).toEqual(["2027-02-15", "2027-02-16"]);
  expect(new Set(sold.map((r) => r.saleId)).size).toBe(1);
  expect(customer.address?.city).toBe("Ortisei");
});

test("staff review, adjust and apply the auto-assign plan", async ({
  page,
  request,
}) => {
  const read = async (): Promise<Snapshot> =>
    (await (await request.get("/api/school")).json()).snapshot;
  const before = await read();
  await page.goto("/?view=planner");
  await page.getByRole("button", { name: "Auto-assign", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Auto-assign" });
  await expect(dialog.getByText(/lessons can be assigned/)).toBeVisible();

  // Nothing is saved yet, and a new time brings an unplaced lesson into the plan.
  expect((await read()).reservations).toEqual(before.reservations);
  const boxes = dialog.getByRole("checkbox");
  const planned = await boxes.count();
  expect(planned).toBeGreaterThan(2);
  await dialog
    .getByRole("button", { name: /^Move / })
    .first()
    .click();
  await expect(boxes).toHaveCount(planned + 1);
  await expect(dialog.getByText(/Agree the new time/)).toBeVisible();

  // Staff can pick someone else and leave a lesson out.
  const picker = dialog.getByRole("combobox").last();
  const other = await picker
    .locator("option:not(:checked)")
    .first()
    .getAttribute("value");
  await picker.selectOption(other);
  await expect(dialog.getByRole("combobox").last()).toHaveValue(other!);
  await boxes.first().uncheck();
  await dialog
    .getByRole("button", { name: `Assign lessons (${planned})` })
    .click();
  await expect(dialog).toBeHidden();

  const after = await read();
  const old = new Map(before.reservations.map((r) => [r.id, r]));
  const assigned = after.reservations.filter(
    (r) => r.instructorId && !old.get(r.id)?.instructorId && !r.courseId,
  );
  expect(assigned.length).toBeGreaterThanOrEqual(planned - 1);
  expect(assigned.some((r) => r.instructorId === other)).toBeTruthy();
  expect(
    assigned.filter((r) => {
      const { date, start } = old.get(r.id)!;
      return r.date !== date || r.start !== start;
    }),
  ).toHaveLength(1);
});
