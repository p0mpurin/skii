# SkiOffice

SkiOffice is the booking and operations app for ski schools. **Ski Pilot** is the instructor workspace. The local demo starts on 19 January 2027 with 500 fictional customers, 30 instructors and 200 reservations.

## Run locally

Use Node.js 22 or later.

```bash
npm ci
npm run dev
```

- [School office sign-in](http://localhost:3000/login)
- [Ski Pilot sign-in](http://localhost:3000/login?workspace=pilot)
- [Customer storefront](http://localhost:3000/storefront)

The demo uses persistent local JSON, simulated payments, and an email outbox. Choose a demo profile on the sign-in screen. Demo access is for fictional data. Legacy reservations and partial payments are preserved. New online bookings charge the full total, and front-desk bookings document the full amount collected by the school.

## Season and stress test

The season runs from **1 December to 31 March** by default. Change the dates and the planner look-back in **Settings → Booking and pricing**. Bookings, storefront slots and rescheduling outside the season are rejected. The planner and display can page back three weeks from today by default, so a stray click cannot drift into old seasons. Reservations and Finance keep the full history.

To test a large school, open **Demo mode → Load stress test**. It loads 150 instructors, 5,000 clients and about 6,500 lessons around the demo date. Set `PISTE_DEMO_SCALE=stress` to start a fresh demo at that size.

## Desk sales

A desk booking can take several lessons in one sale (**Add another lesson** or **Add and repeat next day**), paid with one method and sold all or none; correcting the method changes the whole sale. Saved family members are ticked per lesson, a year of birth keeps ages right, and the form records address, hotel, nationality and privacy consent. Settings can make phone, address or consent mandatory. Mark when the guest asked for the instructor (shown with a star, including in Ski Pilot). A booking shows who sold it and prints an instructor ticket.

## Planning board

Drag across empty cells, or right-click one, to book or block that time. Blocks have a type: unavailable, absent (counted against the instructor), school duty, field work, course duty and ski club (paid, and included in settlements), or office. Move, stretch, edit or delete them on the board. **Block time** covers a whole period on chosen weekdays. **Turn order** ranks school members before associates and external instructors, then by hours given and absences. **Courses** shows group courses as rows (keys: C or F6 boards, D date, T today). Instructors show flags for the languages they teach in (English, Italian, German, French, Spanish, Russian, Polish) and the school's own symbols, defined in **Settings → Instructor symbols** with an icon or one or two letters; the planner filters by both. Coloured dots mark the meeting area, and a warning appears when two lessons in different areas leave too little travel time (set in Settings).

## Planning display

Open **Planning → Display** on a wall screen. It shows one day as a linear timeline with instructors as rows and a live now line. Guest names are shortened to the first name and surname initial. Large schools default to compact rows. Pages rotate every 15 seconds when instructors don't fit on one screen. Select **Full screen** to hide the controls.

## Interface language

Choose English, Italiano, or Deutsch on sign-in, in the office header or Settings, in the Ski Pilot profile, or on a guest page. The choice is saved in that browser and follows you between the apps. School-authored lesson names, notes, and messages keep their original wording.

## Booking and operations

1. Filter by lesson type, age, level and preferred language. Pick an available slot or group, enter participants and pay the full total. The checkout shows the lesson price and the online booking fee separately.
2. Configure private lessons and group courses by sport, age range, qualification and optional cover photo. Assign an instructor in the office. The same availability rules protect manual scheduling, online checkout holds and group capacity. An administrator can record an absence and reassign affected reservations.
3. Open Ski Pilot as that instructor. Browse your own timetable, meeting points, group rosters and student conversations. Use the roster on an assigned lesson to mark an individual participant absent for that session. Students use their private voucher link to start a chat or answer a school information request.
4. In **Finance → Daily takings**, review the chronological register of every amount taken or refunded for a day or a period: time, type, payment method, customer, booking, instructor or course, the staff member who recorded it and the channel. Filter by type, method, sport, staff or channel; totals per method, refunds and the grand total serve as the end-of-day cash check. Switch on **Legal register columns** to add the payer's codice fiscale and residence, then print it or export it to Excel. Desk payments record the signed-in staff member; online payments show as Online.
5. Open **Cash desk** to work the front desk: each person sees their own takings for the open shift, records cash entries (a small sale, an expense), account credit left by a customer and its return, and third-party collections. **Close shift** compares the counted drawer with the register per payment method and requires a note for any difference. Staff can correct the payment method of their own sales until their shift is closed; managers can correct anything, and every correction is logged. Desk bookings accept a discount with a required reason and add-on services (rental, transport, kindergarten) configured in Settings; add-ons go to the third-party register, not the school's sales. Each customer has an account **Statement** with a running balance, printable with their upcoming lessons.
6. In Finance, check gross customer payments, fees, school allocation and Stripe payouts. Open or print payment receipts, log externally issued invoices with their official reference, and export filtered records as CSV. Customer and instructor profiles can store an optional codice fiscale for the invoice register.
7. Open **Email activity** to see confirmation, reminder, schedule-change and information-request records. The demo worker simulates mail delivery when you select **Run demo emails**.

## Lesson meet-ups

Open a booking conversation in Ski Pilot or through the guest's private voucher, then select **Meet-up map**. Each person chooses whether to share. The demo uses sample pins so two people can try it remotely.

In live mode, browsers need HTTPS and location permission. The map accepts updates from one hour before a lesson until 30 minutes after it ends. Sharing stops when you close the map or select **Stop sharing**. Pins expire after 90 seconds without an update. Reassignment clears both pins, and the new instructor and guest can choose to share again. The map uses OpenStreetMap tiles.

## Business model

A configurable fixed online service fee defaults to **€1.50** per checkout. For a €130 lesson the customer pays €131.50, the school receives €130 in its Stripe balance, and the platform receives a €1.50 gross application fee. Stripe processing costs and refunds can affect platform margin. Bank payouts are separate Stripe events. Front-desk transactions carry no platform fee. Seasonal tiers and subscription billing are business options outside the checkout.

Payment receipts and CSV exports support reconciliation. The invoice register stores external document links, amounts, status and SdI references. Finance can download single-line domestic FatturaPA drafts with the school's configured identity and the accountant's chosen VAT treatment. Upload verified XML through the fiscal provider. Desk payment rows can store references returned by an existing fiscal register or the Agenzia delle Entrate portal. Direct fiscal-register or terminal operation requires a hardware/provider integration. Refer to [Agenzia delle Entrate’s electronic invoicing services](https://agenziaentrate.gov.it/portale/web/english/electronic-invoicing) for fiscal document handling.

## Live integrations

The default demo provisions no outside accounts and sends no real emails. To operate a pilot with real records, configure the services below in a separate environment.

| Setting                                                  | Purpose                                                                                                                |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `PISTE_DEMO=false`                                       | Disables fictional login and test data. Use only with Auth and a database configured.                                  |
| `DATABASE_URL` or `POSTGRES_URL`                         | Pooled PostgreSQL URL, required for live mode. The application initializes its snapshot table with DDL.                |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`               | Supabase Auth project used for staff sign-in. Use a publishable key, never a service key.                              |
| `SKIOFFICE_PUBLIC_URL`                                   | Canonical HTTPS origin used for Stripe return URLs and notification links.                                             |
| `STRIPE_SECRET_KEY`, `STRIPE_CONNECTED_ACCOUNT_ID`       | Platform Stripe key and onboarded school Connect account with compatible card and transfer capabilities.               |
| `STRIPE_WEBHOOK_SECRET`, `STRIPE_CONNECT_WEBHOOK_SECRET` | Signing secrets for the two Stripe endpoint subscriptions below.                                                       |
| `RESEND_API_KEY`, `SKIOFFICE_EMAIL_FROM`                 | Email provider key and verified sender.                                                                                |
| `CRON_SECRET`                                            | Authorizes the notification and checkout reconciliation worker.                                                        |
| `SKIOFFICE_DEMO_SECRET`                                  | A random secret of at least 32 characters for hosted demo sign-in. Local mode creates a gitignored file automatically. |
| `BLOB_READ_WRITE_TOKEN`                                  | Optional private Blob repository for a hosted demo. PostgreSQL takes precedence.                                       |
| `PISTE_DEMO_DATE`, `PISTE_DATA_FILE`                     | Optional local demo date and snapshot overrides.                                                                       |
| `SKIOFFICE_STRIPE_TEST=true`                             | Enables Stripe test mode in the fictional demo when configured with a test key.                                        |

### Access

Provision staff users through Supabase. Put `skioffice_tenant: "scuola-seceda"` and `skioffice_role: "owner"`, `"scheduler"`, `"finance"`, or `"instructor"` in trusted **app_metadata**. An instructor also needs `skioffice_instructor_id` matching the saved instructor record. The first owner creates instructors in the office. Live login uses a server-verified session cookie and requires sign-in again after the provider’s access token expires. Staff cannot read instructor chats, and reassignment closes the previous instructor’s access to the thread.

### Stripe Connect

Use Stripe-hosted Checkout with destination charges and an application fee. Configure `/api/stripe/webhook` for two webhook subscriptions:

- **Platform events** for `checkout.session.completed`, `checkout.session.expired`, `charge.refunded`, `transfer.reversed`, and `application_fee.refunded`.
- **Connected account events** for `payout.created`, `payout.updated`, `payout.paid`, `payout.failed`, and `payout.canceled`.

The app holds capacity before opening Stripe Checkout. Only a verified Stripe session can settle or release a hold. Refunds originate in Stripe, with transfer reversal and application-fee refund selected when required by the agreed refund policy. Finance reflects the charge, reversal and fee updates as received. Validate the complete lifecycle with the school’s test Connect account before enabling live keys.

### Customer, partner and front-desk tools

- **Customer import.** Settings accepts comma-, semicolon- and tab-separated exports with separate first name, surname and email columns. Preview deduplication before saving. Reservation, payment and invoice history require a mapped Skiwork export.
- **Customer portal.** `/bookings` uses verified email addresses. Set the Supabase email OTP template to include the code and configure its email delivery before inviting customers.
- **Booking SMS.** In live mode, set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_MESSAGING_SERVICE_SID`. Use a messaging service with opt-out handling. Owners preview recipients who opted in for the selected booking date and location.
- **Sales partners.** Settings generates tracked hotel/agency links and a booking button for a WordPress Custom HTML block. Each lesson has desk, online and hotel/agency pricing. The partner register reports commission accrued from net payments.
- **Check-in and settlements.** Staff can scan a booking voucher with a keyboard-style barcode reader or enter the voucher ID manually. Set the instructor's hourly rate before they confirm delivered lessons. The settlement report records advances and actual payments.
- **Prepaid credit.** Issue gift balances and lesson passes in Finance after collecting payment at the desk. Each redemption covers the entire lesson amount from the prepaid balance.

### Email and reconciliation

Schedule an HTTPS GET to `/api/jobs/notifications` every few minutes with `Authorization: Bearer <CRON_SECRET>`. It delivers queued Resend messages, retries failures and reconciles expired Stripe sessions. New confirmations also trigger a delivery attempt after the reservation or payment response. Reminders use Europe/Rome lesson times. The worker's UI is simulated in demo mode. Review failed notifications in Email activity. The reconciliation worker checks Stripe for a matching session before releasing an expired hold whose creation response was lost.

## Architecture and verification

The local repository serializes writes within one Node process and atomically replaces the JSON snapshot. PostgreSQL uses row locks to protect checkout, group capacity and scheduling across processes. Hosted demo fallback uses temporary storage unless PostgreSQL or private Vercel Blob is configured. The repository currently serves one school per deployment. [database/schema.sql](database/schema.sql) is the normalized Supabase reference schema.

```bash
npm run lint
npm run typecheck
npm test
npx playwright install chromium
npm run test:e2e
npm run build
```

Set `PISTE_BROWSER=msedge` to use an installed Microsoft Edge browser. Browser tests use a separate snapshot. The office overview and storefront use the supplied Val Gardena photographs. The generated app marks are in `public/skioffice-mark.png` and `public/ski-pilot-mark.png`.
