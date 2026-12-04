import { and, asc, eq, gte, inArray, lt, sql } from "drizzle-orm";

import { appointments, services, staffUsers, type Appointment } from "@/db/schema";
import type { Db } from "@/db/types";
import { addDays, atColombo, colomboDate } from "@/lib/time";

import { normaliseReference } from "./appointments";
import { BookingError } from "./errors";
import { inTransaction, type Tx } from "./transaction";

export type Officer = { id: string; officeId: number };

export const ticket = (n: number | null) => (n ? String(n).padStart(3, "0") : null);

async function lockAppointment(tx: Tx, where: ReturnType<typeof eq>) {
  const [a] = await tx.select().from(appointments).where(where).for("update");
  return a;
}

/**
 * Ticket numbers start at 1 each day at each office. The upsert is one atomic statement,
 * so two officers checking people in at the same moment never get the same number.
 */
async function nextTicket(tx: Tx, officeId: number, date: string): Promise<number> {
  // postgres.js returns the rows as an array, PGlite returns { rows }.
  const result: unknown = await tx.execute(sql`
    insert into queue_counters (office_id, queue_date, last_number) values (${officeId}, ${date}, 1)
    on conflict (office_id, queue_date) do update set last_number = queue_counters.last_number + 1
    returning last_number`);
  const rows = (Array.isArray(result) ? result : (result as { rows: unknown[] }).rows) as {
    last_number: number;
  }[];
  return Number(rows[0].last_number);
}

/** Checks in a citizen who has arrived for today's appointment, and gives them a ticket. */
export async function checkIn(
  db: Db,
  reference: string,
  officer: Officer | null,
  officeId: number,
  now: Date,
): Promise<Appointment> {
  const ref = normaliseReference(reference);
  return inTransaction(db, officer?.id ?? null, async (tx) => {
    const appointment = await lockAppointment(tx, eq(appointments.reference, ref));
    if (!appointment || appointment.officeId !== officeId) {
      throw new BookingError("not_here", ref);
    }
    if (appointment.status !== "booked") {
      throw new BookingError("not_waiting", ref);
    }
    const today = colomboDate(now);
    if (colomboDate(appointment.startsAt) !== today) {
      throw new BookingError("not_today", ref);
    }

    const [updated] = await tx
      .update(appointments)
      .set({
        status: "checked_in",
        checkedInAt: now,
        queueDate: today,
        queueNumber: await nextTicket(tx, officeId, today),
      })
      .where(eq(appointments.id, appointment.id))
      .returning();
    return updated;
  });
}

/**
 * Calls the lowest waiting ticket. FOR UPDATE SKIP LOCKED lets several officers press
 * "Call next" at the same moment: each gets a different citizen, and nobody waits.
 */
export async function callNext(db: Db, officer: Officer, now: Date): Promise<Appointment | null> {
  return inTransaction(db, officer.id, async (tx) => {
    const [busy] = await tx
      .select({ id: appointments.id })
      .from(appointments)
      .where(and(eq(appointments.servedBy, officer.id), eq(appointments.status, "serving")));
    if (busy) throw new BookingError("serving");

    const [next] = await tx
      .select()
      .from(appointments)
      .where(
        and(
          eq(appointments.officeId, officer.officeId),
          eq(appointments.status, "checked_in"),
          eq(appointments.queueDate, colomboDate(now)),
        ),
      )
      .orderBy(asc(appointments.queueNumber))
      .limit(1)
      .for("update", { skipLocked: true });
    if (!next) return null;

    const [called] = await tx
      .update(appointments)
      .set({ status: "serving", calledAt: now, servedBy: officer.id })
      .where(eq(appointments.id, next.id))
      .returning();
    return called;
  });
}

export async function completeAppointment(
  db: Db,
  appointmentId: number,
  officer: Officer,
  now: Date,
): Promise<Appointment> {
  return inTransaction(db, officer.id, async (tx) => {
    const appointment = await lockAppointment(tx, eq(appointments.id, appointmentId));
    if (!appointment || appointment.officeId !== officer.officeId) {
      throw new BookingError("not_here", appointment?.reference);
    }
    if (appointment.status !== "serving") {
      throw new BookingError("not_serving", appointment.reference);
    }
    const [done] = await tx
      .update(appointments)
      .set({ status: "completed", completedAt: now })
      .where(eq(appointments.id, appointment.id))
      .returning();
    return done;
  });
}

export async function markMissed(
  db: Db,
  appointmentId: number,
  officer: Officer,
  now: Date,
): Promise<Appointment> {
  return inTransaction(db, officer.id, async (tx) => {
    const appointment = await lockAppointment(tx, eq(appointments.id, appointmentId));
    if (!appointment || appointment.officeId !== officer.officeId) {
      throw new BookingError("not_here", appointment?.reference);
    }
    if (appointment.status !== "booked" && appointment.status !== "checked_in") {
      throw new BookingError("cannot_miss", appointment.reference);
    }
    if (appointment.status === "booked" && appointment.startsAt > now) {
      throw new BookingError("not_started", appointment.reference);
    }
    const [missed] = await tx
      .update(appointments)
      .set({ status: "no_show" })
      .where(eq(appointments.id, appointment.id))
      .returning();
    return missed;
  });
}

/** Everything the queue page needs for today at one office. */
export async function getTodayQueue(db: Db, officeId: number, now: Date) {
  const today = colomboDate(now);
  const rows = await db
    .select({
      appointment: appointments,
      serviceName: services.name,
      servedByName: staffUsers.name,
    })
    .from(appointments)
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .leftJoin(staffUsers, eq(staffUsers.id, appointments.servedBy))
    .where(
      and(
        eq(appointments.officeId, officeId),
        gte(appointments.startsAt, atColombo(today, "00:00")),
        lt(appointments.startsAt, atColombo(addDays(today, 1), "00:00")),
        inArray(appointments.status, ["booked", "checked_in", "serving", "completed", "no_show"]),
      ),
    )
    .orderBy(asc(appointments.startsAt), asc(appointments.id));

  const by = (status: Appointment["status"]) => rows.filter((r) => r.appointment.status === status);
  return {
    expected: by("booked"),
    waiting: by("checked_in").sort(
      (a, b) => (a.appointment.queueNumber ?? 0) - (b.appointment.queueNumber ?? 0),
    ),
    serving: by("serving"),
    finished: rows.filter((r) => ["completed", "no_show"].includes(r.appointment.status)),
  };
}
