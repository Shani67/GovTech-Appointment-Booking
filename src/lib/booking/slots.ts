import { and, asc, eq, gt, gte, lt, sql } from "drizzle-orm";

import { officeServices, services, slots, type Slot } from "@/db/schema";
import type { Db } from "@/db/types";
import { addDays, addMinutes, atColombo, colomboDate, isoWeekday } from "@/lib/time";

import { BOOKING_WINDOW_DAYS, OPENING_HOURS } from "./config";
import { BookingError, NotFoundError } from "./errors";
import { inTransaction } from "./transaction";

const dayStart = (date: string) => atColombo(date, "00:00");

/** Whether a citizen could book this slot now. The database still has the final say. */
export function isBookable(slot: Slot, now: Date): boolean {
  const lastDay = addDays(colomboDate(now), BOOKING_WINDOW_DAYS);
  return (
    !slot.isClosed &&
    slot.bookedCount < slot.capacity &&
    slot.startsAt > now &&
    slot.startsAt < dayStart(addDays(lastDay, 1))
  );
}

export const placesLeft = (slot: Slot) => Math.max(0, slot.capacity - slot.bookedCount);

/**
 * Makes slots from the opening hours for `days` days from `from`. Safe to call often:
 * it does nothing if the last day already has slots, and "on conflict do nothing"
 * skips slots that exist (the exclusion constraint counts as a conflict).
 */
export async function ensureSlots(
  db: Db,
  officeId: number,
  serviceId: number,
  from: string,
  days = BOOKING_WINDOW_DAYS,
): Promise<number> {
  const last = addDays(from, days);
  const [existing] = await db
    .select({ id: slots.id })
    .from(slots)
    .where(
      and(
        eq(slots.officeId, officeId),
        eq(slots.serviceId, serviceId),
        gte(slots.startsAt, dayStart(last)),
        lt(slots.startsAt, dayStart(addDays(last, 1))),
      ),
    )
    .limit(1);
  if (existing) return 0;

  const [offer] = await db
    .select({ counters: officeServices.counters, minutes: services.durationMinutes })
    .from(officeServices)
    .innerJoin(services, eq(services.id, officeServices.serviceId))
    .where(and(eq(officeServices.officeId, officeId), eq(officeServices.serviceId, serviceId)));
  if (!offer) return 0;

  const rows: (typeof slots.$inferInsert)[] = [];
  for (let date = from; date <= last; date = addDays(date, 1)) {
    for (const [open, close] of OPENING_HOURS[isoWeekday(date)] ?? []) {
      const end = atColombo(date, close);
      for (let start = atColombo(date, open); addMinutes(start, offer.minutes) <= end;) {
        const next = addMinutes(start, offer.minutes);
        rows.push({ officeId, serviceId, startsAt: start, endsAt: next, capacity: offer.counters });
        start = next;
      }
    }
  }

  let made = 0;
  for (let i = 0; i < rows.length; i += 500) {
    const inserted = await db
      .insert(slots)
      .values(rows.slice(i, i + 500))
      .onConflictDoNothing()
      .returning({ id: slots.id });
    made += inserted.length;
  }
  return made;
}

export type CalendarDay = { date: string; free: number };

/** The days in the booking window with how many times are free, and the times on one day. */
export async function getCalendar(
  db: Db,
  officeId: number,
  serviceId: number,
  requestedDate: string | undefined,
  now: Date,
): Promise<{ days: CalendarDay[]; date: string | undefined; slots: Slot[] }> {
  const today = colomboDate(now);
  await ensureSlots(db, officeId, serviceId, today);
  const last = addDays(today, BOOKING_WINDOW_DAYS);

  const counts = await db
    .select({
      day: sql<string>`to_char(${slots.startsAt} at time zone 'Asia/Colombo', 'YYYY-MM-DD')`,
      free: sql<number>`count(*)::int`,
    })
    .from(slots)
    .where(
      and(
        eq(slots.officeId, officeId),
        eq(slots.serviceId, serviceId),
        gt(slots.startsAt, now),
        lt(slots.startsAt, dayStart(addDays(last, 1))),
        eq(slots.isClosed, false),
        lt(slots.bookedCount, slots.capacity),
      ),
    )
    .groupBy(sql`1`);
  const free = new Map(counts.map((c) => [c.day, c.free]));

  const days: CalendarDay[] = [];
  for (let date = today; date <= last; date = addDays(date, 1)) {
    if (OPENING_HOURS[isoWeekday(date)]) days.push({ date, free: free.get(date) ?? 0 });
  }

  const date =
    days.find((d) => d.date === requestedDate)?.date ?? days.find((d) => d.free > 0)?.date;
  const daySlots = date ? await slotsOnDay(db, officeId, serviceId, date) : [];
  return { days, date, slots: daySlots };
}

export function slotsOnDay(db: Db, officeId: number, serviceId: number, date: string) {
  return db
    .select()
    .from(slots)
    .where(
      and(
        eq(slots.officeId, officeId),
        eq(slots.serviceId, serviceId),
        gte(slots.startsAt, dayStart(date)),
        lt(slots.startsAt, dayStart(addDays(date, 1))),
      ),
    )
    .orderBy(asc(slots.startsAt));
}

/**
 * A manager changes how many people a time takes, or stops new bookings.
 * `version` is the version the manager saw, so someone else's change is never overwritten.
 */
export async function updateSlot(
  db: Db,
  input: { slotId: number; capacity: number; closed: boolean; version: number },
  manager: { id: string; officeId: number },
): Promise<Slot> {
  return inTransaction(db, manager.id, async (tx) => {
    const [slot] = await tx
      .select()
      .from(slots)
      .where(and(eq(slots.id, input.slotId), eq(slots.officeId, manager.officeId)))
      .for("update");
    if (!slot) throw new NotFoundError("Time not found");

    if (slot.version !== input.version) {
      throw new BookingError("stale");
    }
    if (input.capacity < slot.bookedCount) {
      throw new BookingError("below_booked");
    }

    const [updated] = await tx
      .update(slots)
      .set({ capacity: input.capacity, isClosed: input.closed, version: slot.version + 1 })
      .where(eq(slots.id, slot.id))
      .returning();
    return updated;
  });
}

export async function getSlot(db: Db, slotId: number) {
  const [slot] = await db.select().from(slots).where(eq(slots.id, slotId));
  return slot;
}
