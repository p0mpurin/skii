import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import type { BookingInput, Snapshot } from "../lib/model";

test("customer pays a deposit, admin assigns an instructor and records the balance", async ({
  page,
  request,
}) => {
  await page.goto("/storefront");
  const lesson = page
    .getByRole("article")
    .filter({
      has: page.getByRole("heading", {
        name: "Private ski lesson",
        exact: true,
      }),
    });
  await lesson.getByRole("button", { name: "View availability" }).click();
  const checkout = page.getByRole("dialog");
  await expect(checkout.getByLabel("Duration")).toHaveValue("120");
  await checkout
    .getByLabel("Lesson date", { exact: true })
    .first()
    .fill("2027-01-26");
  await checkout.getByRole("button", { name: "09:00", exact: true }).click();
  await checkout.getByRole("button", { name: "Continue" }).click();
  await checkout.getByLabel("Full name").fill("Dana Browser Ski");
  await checkout.getByRole("button", { name: "Continue" }).click();
  await checkout.getByLabel("Full name").fill("Dana Booking");
  await checkout.getByLabel("Email address").fill("dana-browser@example.com");
  await checkout.getByLabel("Phone number").fill("+39 340 555 0198");
  await checkout.getByLabel("Simulated payment outcome").selectOption("fail");
  await checkout.getByRole("button", { name: "Pay €39" }).click();
  await expect(checkout.getByRole("alert")).toContainText("declined");
  await checkout
    .getByLabel("Simulated payment outcome")
    .selectOption("success");
  await checkout.getByRole("button", { name: "Pay €39" }).click();
  const voucher = page.getByRole("dialog", { name: "Reservation received" });
  await expect(voucher).toContainText("Dana Browser Ski");
  await expect(voucher).toContainText("€39 paid");
  const voucherUrl = await voucher
    .getByRole("link", { name: "Open voucher" })
    .getAttribute("href");
  expect(voucherUrl).toMatch(/^\/voucher\//);
  expect((await request.get(voucherUrl!)).ok()).toBeTruthy();
  await page.goto("/?view=reservations");
  await page.getByPlaceholder("Search name, ID or email…").fill("Dana Booking");
  await page.getByRole("button", { name: /Dana Booking/ }).click();
  const booking = page.getByRole("dialog", { name: /Dana Booking/ });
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
  await booking.getByRole("button", { name: "Record payment" }).click();
  await expect(booking.getByText("Fully paid", { exact: true })).toBeVisible();
  await page.reload();
  await page.getByPlaceholder("Search name, ID or email…").fill("Dana Booking");
  await expect(
    page.getByRole("table").getByText("Fully paid", { exact: true }),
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
  await booking.getByLabel("Customer name").fill("Telephone Guest");
  await booking.getByLabel("Email").fill("telephone-test@example.com");
  await booking.getByLabel("Full name").fill("Telephone Participant");
  await booking.getByRole("button", { name: "Create reservation" }).click();
  const details = page.getByRole("dialog", { name: /Telephone Guest/ });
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
