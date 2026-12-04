import { and, asc, desc, eq, inArray } from "drizzle-orm";

import {
  appointmentEvents,
  appointments,
  offices,
  OPEN_STATUSES,
  services,
  slots,
  staffUsers,
  type Appointment,
} from "@/db/schema";
import type { Db } from "@/db/types";

import { BookingError, NotFoundError } from "./errors";
import { isBookable, placesLeft } from "./slots";
import { inTransaction } from "./transaction";

export const normaliseEmail = (email: string) => email.trim().toLowerCase();
export const normaliseReference = (reference: string) =>
  reference.trim().toUpperCase().replace(/\s+/g, "");

export const isOpen = (a: Pick<Appointment, "status">) =>
  (OPEN_STATUSES as readonly string[]).includes(a.status);

/** A citizen can change or cancel a booked appointment until it starts. */
export const canChange = (a: Pick<Appointment, "status" | "startsAt">, now: Date) =>
  a.status === "booked" && a.startsAt > now;

function refuseUnbookable(slot: typeof slots.$inferSelect, now: Date) {
  if (isBookable(slot, now)) return;
  if (!slot.isClosed && slot.startsAt > now && placesLeft(slot) === 0) {
    throw new BookingError("full");
  }
  throw new BookingError("unavailable");
}

/**
 * Books a place. The slot row is locked (SELECT ... FOR UPDATE) so the checks below are
 * still true when the row is written. Behind that, the database constraints refuse
 * anything that would overbook the slot or double book the person.
 */
export async function bookAppointment(
  db: Db,
  input: { slotId: number; name: string; email: string },
  now: Date,
): Promise<Appointment> {
  const email = normaliseEmail(input.email);
  return inTransaction(db, null, async (tx) => {
    const [slot] = await tx.select().from(slots).where(eq(slots.id, input.slotId)).for("update");
    if (!slot) throw new NotFoundError("Time not found");
    refuseUnbookable(slot, now);

    const [existing] = await tx
      .select({ id: appointments.id })
      .from(appointments)
      .where(
        and(
          eq(appointments.citizenEmail, email),
          eq(appointments.serviceId, slot.serviceId),
          inArray(appointments.status, [...OPEN_STATUSES]),
        ),
      );
    if (existing) {
      throw new BookingError("duplicate");
    }

    // Only the person and the slot are written: the database fills in the reference
    // and copies the office, service and times from the slot.
    const [appointment] = await tx
      .insert(appointments)
      .values({
        citizenName: input.name.trim(),
        citizenEmail: email,
        slotId: slot.id,
      } as typeof appointments.$inferInsert)
      .returning();
    return appointment;
  });
}

export async function rescheduleAppointment(
  db: Db,
  appointmentId: number,
  newSlotId: number,
  now: Date,
): Promise<Appointment> {
  return inTransaction(db, null, async (tx) => {
    const [appointment] = await tx
      .select()
      .from(appointments)
      .where(eq(appointments.id, appointmentId))
      .for("update");
    if (!appointment) throw new NotFoundError("Appointment not found");

    // Lock both slots, always in id order, so two people swapping times cannot deadlock.
    const locked = await tx
      .select()
      .from(slots)
      .where(inArray(slots.id, [appointment.slotId, newSlotId]))
      .orderBy(asc(slots.id))
      .for("update");
    const slot = locked.find((s) => s.id === newSlotId);
    if (!slot) throw new NotFoundError("Time not found");

    if (!canChange(appointment, now)) {
      throw new BookingError("cannot_change");
    }
    if (slot.id === appointment.slotId) {
      throw new BookingError("same_time");
    }
    if (slot.serviceId !== appointment.serviceId) {
      throw new BookingError("other_service");
    }
    refuseUnbookable(slot, now);

    const [moved] = await tx
      .update(appointments)
      .set({ slotId: slot.id })
      .where(eq(appointments.id, appointment.id))
      .returning();
    return moved;
  });
}

export async function cancelAppointment(
  db: Db,
  appointmentId: number,
  now: Date,
): Promise<Appointment> {
  return inTransaction(db, null, async (tx) => {
    const [appointment] = await tx
      .select()
      .from(appointments)
      .where(eq(appointments.id, appointmentId))
      .for("update");
    if (!appointment) throw new NotFoundError("Appointment not found");
    if (!canChange(appointment, now)) {
      throw new BookingError("cannot_cancel");
    }

    // The trigger gives the place back to the slot.
    const [cancelled] = await tx
      .update(appointments)
      .set({ status: "cancelled", cancelledAt: now })
      .where(eq(appointments.id, appointment.id))
      .returning();
    return cancelled;
  });
}

/** Both must match, so a reference alone (which could be guessed) reveals nothing. */
export async function findForCitizen(db: Db, reference: string, email: string) {
  const [appointment] = await db
    .select({ id: appointments.id, reference: appointments.reference })
    .from(appointments)
    .where(
      and(
        eq(appointments.reference, normaliseReference(reference)),
        eq(appointments.citizenEmail, normaliseEmail(email)),
      ),
    );
  return appointment;
}

export async function getAppointmentDetails(db: Db, reference: string) {
  const [row] = await db
    .select({ appointment: appointments, office: offices, service: services })
    .from(appointments)
    .innerJoin(offices, eq(offices.id, appointments.officeId))
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .where(eq(appointments.reference, normaliseReference(reference)));
  if (!row) return undefined;

  const events = await db
    .select({
      id: appointmentEvents.id,
      event: appointmentEvents.event,
      details: appointmentEvents.details,
      createdAt: appointmentEvents.createdAt,
      staffName: staffUsers.name,
    })
    .from(appointmentEvents)
    .leftJoin(staffUsers, eq(staffUsers.id, appointmentEvents.actorStaffId))
    .where(eq(appointmentEvents.appointmentId, row.appointment.id))
    .orderBy(asc(appointmentEvents.id));
  return { ...row, events };
}

/** Other appointments booked with the same email, newest first (for the citizen's own list). */
export async function listForEmail(db: Db, email: string) {
  return db
    .select({ appointment: appointments, office: offices, service: services })
    .from(appointments)
    .innerJoin(offices, eq(offices.id, appointments.officeId))
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .where(eq(appointments.citizenEmail, normaliseEmail(email)))
    .orderBy(desc(appointments.startsAt));
}
