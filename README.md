# Book an appointment: a public service that cannot double book

[![CI](https://github.com/Shani67/GovTech-Appointment-Booking/actions/workflows/ci.yml/badge.svg)](https://github.com/Shani67/GovTech-Appointment-Booking/actions/workflows/ci.yml)

Citizens book a time at a council office for services such as an identity card or passport fingerprints. Staff check people in, run the queue and set how many people each time can take. The interesting part is the database: PostgreSQL itself makes overbooking and double booking impossible, even when many people try to book the last place at the same moment.

> **Demo only.** Lakeside Municipal Council is fictional and this is not a real government service.

![Choose a time](docs/screenshots/choose-a-time.png)

## What it does

**For citizens** (no account needed)

- Choose a service, an office, a day and a time. Full and closed times are shown, not hidden.
- Check the details, enter a name and email, and get a reference like `APT-001234`.
- Change the time or cancel until the appointment starts. Another browser needs the reference and the email address.

**For council staff**

- **Counter officers** check people in by reference, which gives them a ticket number, then call the next ticket and complete it, or mark people as missed.
- **Office managers** also change how many places each time has, or stop new bookings for a time.
- Every change is kept in the appointment's history, with the staff member who made it.

| Appointment booked                                             | Today's queue                                    |
| -------------------------------------------------------------- | ------------------------------------------------ |
| ![Appointment booked](docs/screenshots/appointment-booked.png) | ![Staff queue](docs/screenshots/staff-queue.png) |

<details>
<summary>Start page, and times and places for managers</summary>

![Start page](docs/screenshots/start.png)
![Times and places](docs/screenshots/times-and-places.png)

</details>

## Tech stack

Next.js 16 (App Router, server actions), React 19, TypeScript (strict), Tailwind CSS 4, PostgreSQL 17 with Drizzle ORM, PGlite, Zod, Vitest, Playwright and axe-core, GitHub Actions, Vercel and Neon.

## Database design

```mermaid
erDiagram
    offices ||--o{ office_services : offers
    services ||--o{ office_services : "offered at"
    office_services ||--o{ slots : "has times"
    slots ||--o{ appointments : "holds"
    appointments ||--o{ appointment_events : "has history"
    offices ||--o{ staff_users : employs
    staff_users ||--o{ appointment_events : "acts in"
    offices ||--o{ queue_counters : "numbers tickets"

    office_services {
        int office_id PK
        int service_id PK
        smallint counters "default places per time"
    }
    slots {
        serial id PK
        timestamptz starts_at
        timestamptz ends_at
        smallint capacity
        smallint booked_count "kept by a trigger"
        boolean is_closed
        int version "optimistic locking"
    }
    appointments {
        serial id PK
        text reference UK "APT-NNNNNN from a sequence"
        text citizen_email "lower case, CHECK"
        int slot_id FK
        int office_id "copied from the slot"
        int service_id "copied from the slot"
        timestamptz starts_at "copied from the slot"
        appointment_status status
        smallint queue_number "unique per office per day"
        uuid served_by FK
    }
    appointment_events {
        serial id PK
        text event
        jsonb details
        uuid actor_staff_id FK
    }
    queue_counters {
        int office_id PK
        date queue_date PK
        smallint last_number
    }
```

```mermaid
stateDiagram-v2
    [*] --> booked: citizen books
    booked --> cancelled: citizen cancels
    booked --> checked_in: arrives, gets a ticket
    booked --> no_show: staff, after the start time
    checked_in --> serving: officer calls next
    checked_in --> no_show: staff
    serving --> completed: officer
```

### How the database stops overbooking and double booking

All of this is in [`drizzle/0001_booking_rules.sql`](drizzle/0001_booking_rules.sql). Each rule has a test that writes raw SQL, skipping the app, to show the database refuses it on its own.

| Rule                                                     | How PostgreSQL enforces it                                                                                                                                   |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A time can never take more people than its capacity      | A trigger keeps `slots.booked_count` in step with appointments, and `CHECK (booked_count BETWEEN 0 AND capacity)` rejects the booking that would overfill it |
| Capacity cannot be cut below the people already booked   | The same `CHECK`                                                                                                                                             |
| One open appointment per person per service              | Partial unique index on `(citizen_email, service_id) WHERE status IN ('booked', 'checked_in', 'serving')`                                                    |
| One person cannot be in two places at once               | Exclusion constraint with `btree_gist`: `EXCLUDE USING gist (citizen_email WITH =, tstzrange(starts_at, ends_at) WITH &&)` for open appointments             |
| Times for one service at one office never overlap        | Exclusion constraint on `slots`                                                                                                                              |
| A time exists only for a service its office offers       | Composite foreign key `(office_id, service_id)` to `office_services`                                                                                         |
| An appointment's office, service and time match its slot | A `BEFORE` trigger copies them from the slot, whatever the app sends                                                                                         |
| Status only moves along the diagram above                | A `BEFORE UPDATE` trigger, plus `CHECK`s such as "a ticket number exactly when checked in"                                                                   |
| An officer serves one person at a time                   | Partial unique index on `served_by WHERE status = 'serving'`                                                                                                 |
| Every change is recorded, with who made it               | An `AFTER` trigger writes `appointment_events`. The app names the staff member with `set_config('app.actor_id', …, true)` for that transaction only          |

### Concurrency

The app checks each rule first so it can give a clear message, and locks what it reads so the check is still true when it writes. The constraints above are the safety net.

- **Booking** locks the slot row with `SELECT … FOR UPDATE`, so people racing for one time queue up instead of all seeing "1 place left".
- **Moving** an appointment locks both slots in id order, so two people swapping times cannot deadlock.
- **Ticket numbers** come from one atomic `INSERT … ON CONFLICT DO UPDATE … RETURNING`, so people checked in together never share a number.
- **Call next** uses `FOR UPDATE SKIP LOCKED`, so officers pressing it at the same moment each get a different person and nobody waits.
- **Managers** editing the same time use optimistic locking (`version`), so one cannot silently overwrite the other.

[`concurrency.test.ts`](src/lib/booking/__tests__/concurrency.test.ts) proves these against a real PostgreSQL server: 20 people racing for 3 places, 25 raw inserts with no app lock at all, a double-clicked Book button, 16 people swapping times, 12 simultaneous check-ins and 4 officers calling at once.

## Accessibility

Built to meet WCAG 2.2 AA, following public sector design patterns:

- One question per page, a check page before booking, and a confirmation panel with the reference.
- Days are links and times are radio buttons, so no date picker widget is needed.
- An error summary that takes focus and links to each field, and "Error:" in the page title.
- Every journey works with JavaScript turned off: each booking step is a plain `GET` form, and actions are server actions with progressive enhancement.
- A skip link, landmarks, one `h1` per page, unique titles and a high-contrast focus style.
- Reflows at 320px wide without horizontal scrolling.

Playwright runs axe-core on every page, on desktop and mobile. Automated tools find only some problems, so this is not a replacement for a manual audit. See the [accessibility statement](src/app/accessibility/page.tsx).

## Run it locally

You need Node.js 22.

```bash
npm install
npm run dev
```

Open http://localhost:3000. No database setup is needed: without `DATABASE_URL` the app runs PostgreSQL compiled to WebAssembly ([PGlite](https://pglite.dev)) in the Node process, and migrates and seeds itself.

For the staff area, go to `/staff` and sign in with the password `demo-password` as:

- `officer@council.example` (counter officer, Lakeside Civic Centre)
- `manager@council.example` (office manager, Lakeside Civic Centre)

To use PostgreSQL instead, copy `.env.example` to `.env.local`, set `DATABASE_URL`, then run `npm run db:migrate` and `npm run db:seed`.

## Tests

```bash
npm test            # 44 unit, database and concurrency tests (Vitest)
npm run test:e2e    # 41 end-to-end and accessibility tests (Playwright + axe)
npm run lint
npm run typecheck
```

- The database tests run against PGlite with the real migrations, so they need no Docker.
- The 6 concurrency tests need a real server with many connections. Set `TEST_DATABASE_URL` to a database they may wipe; otherwise they are skipped. CI runs them on PostgreSQL 17.
- The end-to-end tests freeze the app's clock on a Monday morning with `FIXED_NOW`, so today's queue always has people in it. Seed the database with the same value (see [`ci.yml`](.github/workflows/ci.yml)).

## Deploy (Vercel and Neon)

1. Create a free Postgres database on [Neon](https://neon.tech). Copy the **direct** connection string (the host without `-pooler`), so migrations run cleanly.
2. Import this repository on [Vercel](https://vercel.com) and add these environment variables:
   - `DATABASE_URL`: the Neon connection string
   - `STAFF_DEMO_PASSWORD`: the password for the demo staff accounts
   - `SESSION_SECRET`: any long random string
   - `CRON_SECRET`: any long random string, for the daily job
3. Deploy. The `vercel-build` script applies migrations and adds the demo data before building.

A daily cron job ([`vercel.json`](vercel.json)) runs at 8am Sri Lanka time. It makes slots for the next 21 days, adds fictional visitors to each office's queue, and deletes expired staff sessions.

## Project structure

```
drizzle/                 SQL migrations: tables, then the booking rules (triggers, constraints)
scripts/                 migrate and seed commands
src/db/                  schema, database client, PGlite setup, seed data
src/lib/booking/         booking, moving, cancelling, slots, the queue (all SQL lives here)
src/lib/staff/           password hashing and staff sessions
src/lib/citizen-access.ts  the signed cookie that lets a browser open its appointments
src/app/book/            the booking journey
src/app/manage/          finding an appointment by reference and email
src/app/appointments/    viewing, moving and cancelling an appointment
src/app/staff/           the queue and times and places
e2e/                     Playwright and axe tests
```
