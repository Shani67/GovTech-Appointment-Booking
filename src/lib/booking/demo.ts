import { and, asc, eq, gte, inArray, lt } from "drizzle-orm";

import { appointments, officeServices, OPEN_STATUSES, slots } from "@/db/schema";
import type { Db } from "@/db/types";
import { addDays, addMinutes, atColombo, colomboDate } from "@/lib/time";

import { BookingError } from "./errors";
import { checkIn } from "./queue";
import { ensureSlots } from "./slots";
import { inTransaction } from "./transaction";

const VISITORS = [
  "Sanduni Perera",
  "Tharindu Silva",
  "Fathima Hassan",
  "Kavindi Bandara",
  "Arjun Nadarajah",
  "Dilshan Fernando",
  "Ishara Jayasinghe",
  "Mohamed Rizwan",
  "Priya Selvaraj",
  "Ruwan Wickramasinghe",
  "Nadeesha Gunawardena",
  "Chamath Rathnayake",
];

const emailFor = (name: string) => `${name.toLowerCase().replace(/\s+/g, ".")}@example.com`;

/**
 * Fills today's queue at an office with fictional visitors, so the staff pages have
 * something to show whenever a reviewer opens the demo. Books up to three people per
 * service, spread over the day, and checks in those due within the hour.
 * Unless `force` is set, it does nothing when the office already has visitors today.
 */
export async function fillDemoQueue(
  db: Db,
  officeId: number,
  now: Date,
  { force = false } = {},
): Promise<number> {
  const today = colomboDate(now);
  const todayRange = and(
    eq(slots.officeId, officeId),
    gte(slots.startsAt, atColombo(today, "00:00")),
    lt(slots.startsAt, atColombo(addDays(today, 1), "00:00")),
  );

  if (!force) {
    const [any] = await db
      .select({ id: appointments.id })
      .from(appointments)
      .innerJoin(slots, eq(slots.id, appointments.slotId))
      .where(and(todayRange, inArray(appointments.status, [...OPEN_STATUSES])))
      .limit(1);
    if (any) return 0;
  }

  const offered = await db
    .select({ serviceId: officeServices.serviceId })
    .from(officeServices)
    .where(eq(officeServices.officeId, officeId));

  let added = 0;
  let visitor = Math.floor(now.getTime() / 60_000) % VISITORS.length;
  for (const { serviceId } of offered) {
    await ensureSlots(db, officeId, serviceId, today);
    const free = (
      await db
        .select()
        .from(slots)
        .where(and(todayRange, eq(slots.serviceId, serviceId)))
        .orderBy(asc(slots.startsAt))
    ).filter((s) => !s.isClosed && s.bookedCount < s.capacity);
    if (free.length === 0) continue;

    const picks = [...new Set([0, Math.floor(free.length / 2), free.length - 1])].map(
      (i) => free[i],
    );
    for (const slot of picks) {
      // Try visitors until one has no clash with their other demo appointments.
      for (let tries = 0; tries < VISITORS.length; tries++) {
        const name = VISITORS[visitor++ % VISITORS.length];
        try {
          // Inserted directly: demo visitors may be booked into times that have started.
          // The database rules still apply.
          const appointment = await inTransaction(db, null, async (tx) => {
            const [a] = await tx
              .insert(appointments)
              .values({
                citizenName: name,
                citizenEmail: emailFor(name),
                slotId: slot.id,
              } as typeof appointments.$inferInsert)
              .returning();
            return a;
          });
          added++;
          if (appointment.startsAt <= addMinutes(now, 60)) {
            await checkIn(db, appointment.reference, null, officeId, now);
          }
          break;
        } catch (error) {
          if (!(error instanceof BookingError)) throw error;
        }
      }
    }
  }
  return added;
}
