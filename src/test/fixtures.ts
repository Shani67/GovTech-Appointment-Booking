import { eq, sql } from "drizzle-orm";

import { officeServices, offices, services, slots, staffUsers, type Slot } from "@/db/schema";
import type { Db } from "@/db/types";
import { addMinutes, atColombo } from "@/lib/time";

/** Monday 7 December 2026, 8am in Colombo. Tests pass this as "now". */
export const NOW = atColombo("2026-12-07", "08:00");

let n = 0;

export async function makeOffice(db: Db) {
  n++;
  const [office] = await db
    .insert(offices)
    .values({ slug: `office-${n}`, name: `Office ${n}`, address: `${n} Main Street` })
    .returning();
  return office;
}

export async function makeService(db: Db, durationMinutes = 30) {
  n++;
  const [service] = await db
    .insert(services)
    .values({
      slug: `service-${n}`,
      name: `Service ${n}`,
      summary: "A test service.",
      whatToBring: "Your identity card",
      durationMinutes,
    })
    .returning();
  return service;
}

/** A slot (tomorrow at 10am by default), creating the office and service if not given. */
export async function makeSlot(
  db: Db,
  {
    at = atColombo("2026-12-08", "10:00"),
    capacity = 2,
    minutes = 30,
    officeId,
    serviceId,
    isClosed = false,
  }: {
    at?: Date;
    capacity?: number;
    minutes?: number;
    officeId?: number;
    serviceId?: number;
    isClosed?: boolean;
  } = {},
): Promise<Slot> {
  officeId ??= (await makeOffice(db)).id;
  serviceId ??= (await makeService(db, minutes)).id;
  await db
    .insert(officeServices)
    .values({ officeId, serviceId, counters: capacity })
    .onConflictDoNothing();
  const [slot] = await db
    .insert(slots)
    .values({
      officeId,
      serviceId,
      startsAt: at,
      endsAt: addMinutes(at, minutes),
      capacity,
      isClosed,
    })
    .returning();
  return slot;
}

export const another =
  (slot: Slot, at: Date, extra: Parameters<typeof makeSlot>[1] = {}) =>
  (db: Db) =>
    makeSlot(db, { officeId: slot.officeId, serviceId: slot.serviceId, at, ...extra });

export async function makeStaff(db: Db, officeId: number, role: "officer" | "manager" = "officer") {
  n++;
  const [staff] = await db
    .insert(staffUsers)
    .values({
      email: `staff${n}@example.com`,
      name: `Staff ${n}`,
      role,
      officeId,
      passwordHash: "x",
    })
    .returning();
  return staff;
}

export async function slotNow(db: Db, id: number) {
  const [slot] = await db.select().from(slots).where(eq(slots.id, id));
  return slot;
}

/** Empties every table (for tests against a shared real PostgreSQL database). */
export async function truncateAll(db: Db) {
  await db.execute(sql`truncate offices, services, office_services, slots, staff_users,
    staff_sessions, appointments, appointment_events, queue_counters restart identity cascade`);
}

/** Rows from db.execute(): postgres.js returns an array, PGlite returns { rows }. */
export function rowsOf<T>(result: unknown): T[] {
  return (Array.isArray(result) ? result : (result as { rows: unknown[] }).rows) as T[];
}
