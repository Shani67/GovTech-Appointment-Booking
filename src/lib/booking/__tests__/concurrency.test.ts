// @vitest-environment node
import { count, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import * as schema from "@/db/schema";
import { appointments } from "@/db/schema";
import type { Db } from "@/db/types";
import { another, makeSlot, makeStaff, NOW, slotNow, truncateAll } from "@/test/fixtures";
import { atColombo } from "@/lib/time";

import { bookAppointment, rescheduleAppointment } from "../appointments";
import { BookingError } from "../errors";
import { callNext, checkIn } from "../queue";

/*
 * Real races need a real PostgreSQL server with many connections (PGlite has one).
 * Set TEST_DATABASE_URL to a database these tests may wipe, for example:
 *   TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/appointments_test npm test
 * CI runs them against a PostgreSQL 17 service.
 */
const url = process.env.TEST_DATABASE_URL;

let client: postgres.Sql;
let db: Db;

const settle = <T>(work: (() => Promise<T>)[]) => Promise.allSettled(work.map((w) => w()));
const succeeded = <T>(results: PromiseSettledResult<T>[]) =>
  results
    .filter((r): r is PromiseFulfilledResult<T> => r.status === "fulfilled")
    .map((r) => r.value);
const failures = (results: PromiseSettledResult<unknown>[]) =>
  results.filter((r): r is PromiseRejectedResult => r.status === "rejected").map((r) => r.reason);

describe.skipIf(!url)("under concurrent load (real PostgreSQL)", () => {
  beforeAll(async () => {
    client = postgres(url!, { max: 25, onnotice: () => {} });
    await client.unsafe(
      "drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;",
    );
    db = drizzle(client, { schema }) as unknown as Db;
    await migrate(drizzle(client), { migrationsFolder: "drizzle" });
  }, 30_000);
  afterAll(async () => client?.end());
  beforeEach(async () => truncateAll(db));

  it("20 people racing for 3 places: exactly 3 get one", async () => {
    const slot = await makeSlot(db, { capacity: 3 });
    const results = await settle(
      Array.from(
        { length: 20 },
        (_, i) => () =>
          bookAppointment(
            db,
            { slotId: slot.id, name: `Racer ${i}`, email: `racer${i}@example.com` },
            NOW,
          ),
      ),
    );

    expect(succeeded(results)).toHaveLength(3);
    expect(failures(results).every((e) => e instanceof BookingError)).toBe(true);
    expect((await slotNow(db, slot.id)).bookedCount).toBe(3);
    const [{ total }] = await db.select({ total: count() }).from(appointments);
    expect(total).toBe(3);
  });

  it("even without the app's row lock, the database alone stops overbooking", async () => {
    const slot = await makeSlot(db, { capacity: 4 });
    const results = await settle(
      Array.from(
        { length: 25 },
        (_, i) => () =>
          db.execute(sql`insert into appointments (citizen_name, citizen_email, slot_id)
          values ('Raw', ${`raw${i}@example.com`}, ${slot.id})`),
      ),
    );

    expect(succeeded(results)).toHaveLength(4);
    expect((await slotNow(db, slot.id)).bookedCount).toBe(4);
  });

  it("a double-clicked Book button makes one appointment", async () => {
    const slot = await makeSlot(db, { capacity: 10 });
    const results = await settle(
      Array.from(
        { length: 10 },
        () => () =>
          bookAppointment(db, { slotId: slot.id, name: "Nimal", email: "nimal@example.com" }, NOW),
      ),
    );

    expect(succeeded(results)).toHaveLength(1);
    expect((await slotNow(db, slot.id)).bookedCount).toBe(1);
  });

  it("people swapping times at the same moment do not deadlock", async () => {
    const a = await makeSlot(db, { capacity: 10 });
    const b = await another(a, atColombo("2026-12-08", "14:00"), { capacity: 10 })(db);
    const onA = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        bookAppointment(db, { slotId: a.id, name: "A", email: `a${i}@example.com` }, NOW),
      ),
    );
    const onB = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        bookAppointment(db, { slotId: b.id, name: "B", email: `b${i}@example.com` }, NOW),
      ),
    );

    const results = await settle([
      ...onA.map((x) => () => rescheduleAppointment(db, x.id, b.id, NOW)),
      ...onB.map((x) => () => rescheduleAppointment(db, x.id, a.id, NOW)),
    ]);

    expect(failures(results)).toEqual([]);
    expect((await slotNow(db, a.id)).bookedCount).toBe(8);
    expect((await slotNow(db, b.id)).bookedCount).toBe(8);
  });

  it("people checked in together get different ticket numbers", async () => {
    const slot = await makeSlot(db, { at: atColombo("2026-12-07", "09:00"), capacity: 12 });
    const early = atColombo("2026-12-07", "07:00");
    const booked = await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        bookAppointment(db, { slotId: slot.id, name: `P${i}`, email: `p${i}@example.com` }, early),
      ),
    );
    const checkedIn = await Promise.all(
      booked.map((x) => checkIn(db, x.reference, null, slot.officeId, NOW)),
    );

    expect(checkedIn.map((x) => x.queueNumber).sort((p, q) => p! - q!)).toEqual(
      Array.from({ length: 12 }, (_, i) => i + 1),
    );
  });

  it("officers pressing Call next together each get a different citizen", async () => {
    const slot = await makeSlot(db, { at: atColombo("2026-12-07", "09:00"), capacity: 6 });
    const early = atColombo("2026-12-07", "07:00");
    for (let i = 0; i < 6; i++) {
      const x = await bookAppointment(
        db,
        { slotId: slot.id, name: `W${i}`, email: `w${i}@example.com` },
        early,
      );
      await checkIn(db, x.reference, null, slot.officeId, NOW);
    }
    const officers = await Promise.all(
      Array.from({ length: 4 }, () => makeStaff(db, slot.officeId)),
    );

    const called = await Promise.all(officers.map((o) => callNext(db, o, NOW)));

    const ids = called.map((c) => c?.id);
    expect(new Set(ids).size).toBe(4);
    expect(called.map((c) => c?.queueNumber).sort()).toEqual([1, 2, 3, 4]);
    const serving = await db.select().from(appointments).where(eq(appointments.status, "serving"));
    expect(serving).toHaveLength(4);
  });
});
