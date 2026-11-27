# Piste

Piste is a ski-school operations demo for a fictional Val Gardena school. The storefront, planner, reservations and finance use the same tenant data and booking rules.

## Run locally

Use Node.js 22 or later.

```bash
npm ci
npm run dev
```

Open [the dashboard](http://localhost:3000/) and [the customer storefront](http://localhost:3000/storefront). The demo begins on 19 January 2027 with 500 fictional customers, 30 instructors and 200 reservations. The planner, directory and storefront are prepopulated.

| Variable | Purpose |
| --- | --- |
| `PISTE_DEMO_DATE` | Override the initial and reset date in YYYY-MM-DD format. |
| `PISTE_DATA_FILE` | Override the local JSON repository file. The default is `.piste/demo.json`. |
| `DATABASE_URL` or `POSTGRES_URL` | Use PostgreSQL for durable shared previews. Use a pooled connection URL with DDL permission for the first run. |
| `BLOB_READ_WRITE_TOKEN` | Optional private Vercel Blob repository for the fictional hosted demo. PostgreSQL takes precedence. |
| `PISTE_DEMO=false` | Disables demo admin access and reset. Production identity and role enforcement still require integration. |

## Demo walkthrough

1. Open the storefront. Select a private ski lesson, pick two hours and an available time, enter your participant and contact details, then pay a simulated deposit. The voucher is printable from the browser.
2. Open Reservations. Find the booking by customer or voucher reference, open Assignment, and accept one of the ranked instructors. The planner and availability use the updated schedule.
3. In Planning, click an available cell to create a telephone reservation with the instructor, date and start time already filled. Drag or resize a private lesson to adjust its schedule. The assignment form also supports keyboard scheduling.
4. Try to assign two overlapping lessons to one instructor. The server rejects the second allocation and explains the conflict.
5. Open an instructor profile and record an absence covering a lesson. Open the affected reservation from the Needs attention filter to see alternative instructors.
6. Publish a group course with a small capacity. Book its last seat through the storefront and confirm it shows as fully booked.
7. On a reservation’s Payments tab, record its remaining balance. The ledger and payment badge update together.

Demo Mode also opens the populated planner date, filters pending reservations and resets fictional records. Checkout can simulate either a successful or declined payment.

## Architecture

The application uses Next.js App Router, TypeScript, Tailwind CSS, shadcn-style primitives, Lucide, dnd-kit, next-intl and Recharts. The customer-facing catalog and checkout interface support English, Italian and German. School-authored text and admin screens are displayed in their original language.

The booking route validates payloads before executing a repository transaction. Booking rules handle pricing, group eligibility and capacity, roster changes, ledger balances, and assignment conflicts. Unassigned private requests reserve feasible instructor capacity. Instructor ranking is deterministic and explains its scores through language, student experience, preferred instructor, repeat customer, schedule fit and workload.

The local repository serializes writes in one Node process and atomically replaces the snapshot file. Run a single instance against each local data file. The PostgreSQL demo adapter locks a per-tenant row inside a transaction for cross-process writes. The private Vercel Blob adapter uses conditional writes and retries on concurrent edits. Vercel’s temporary filesystem is a fallback for previews without either storage configuration and can lose changes when instances recycle.

The single-tenant demo admin is intentionally accessible to demo viewers. Use fictional data and deployment protection when sharing it. Real customer data requires identity, tenant authorization, audit controls, and production operations. The normalized, tenant-keyed Supabase schema in [database/schema.sql](database/schema.sql) models the production constraints and transaction boundaries. The running demo adapters use a snapshot, while the normalized schema is a reference migration.

All financial values use integer cents. Reservations use Europe/Rome calendar days and wall-clock minutes. Transaction timestamps are ISO UTC and display in Europe/Rome. Checkout is simulated and its vouchers serve as booking confirmations.

## Skiwork coverage

The demo covers dynamic planning, online private and group bookings, instructor rankings, deposits and balances, digital or printable vouchers, customer and course rosters, agency booking attribution, and operational reporting. A dedicated instructor login and app, fiscal accounting and instructor settlements, external agency sales, and production notifications are outside the initial demo scope. See [Skiwork’s feature overview](https://skiwork.it/il-software-2/).

## Verify

```bash
npm run lint
npm run typecheck
npm test
npx playwright install chromium
npm run test:e2e
npm run build
```

Set `PISTE_BROWSER=msedge` to use an installed Microsoft Edge browser. Browser tests use a separate temporary snapshot. They cover checkout failure and retry, deposit-to-balance, assignment, directory pagination, calendar entry, and simultaneous attempts to buy the last seat.

The Alpine hero photograph is an AI-generated visual for this fictional demonstration.
