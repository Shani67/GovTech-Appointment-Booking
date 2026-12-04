// @vitest-environment node
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createPgliteDb } from "@/db/pglite";
import { appointmentEvents, appointments } from "@/db/schema";
import type { Db } from "@/db/types";
import { another, makeOffice, makeSlot, NOW, slotNow } from "@/test/fixtures";
import { atColombo } from "@/lib/time";

import {
  bookAppointment,
  cancelAppointment,
  findForCitizen,
  getAppointmentDetails,
  rescheduleAppointment,
} from "../appointments";
import { BookingError } from "../errors";
import { ensureSlots, getCalendar, updateSlot } from "../slots";

let db: Db;
let close: () => Promise<void>;
beforeAll(async () => ({ db, close } = await createPgliteDb()));
afterAll(() => close());

let people = 0;
const person = () => ({ name: "Sanduni Perera", email: `Person${++people}@Example.com` });

describe("booking", () => {
  it("books a place and the database fills in the details", async () => {
    const slot = await makeSlot(db, { capacity: 2 });
    const a = await bookAppointment(db, { slotId: slot.id, ...person() }, NOW);

    expect(a.reference).toMatch(/^APT-\d{6}$/);
    expect(a.citizenEmail).toBe(`person${people}@example.com`);
    expect(a.officeId).toBe(slot.officeId);
    expect(a.serviceId).toBe(slot.serviceId);
    expect(a.startsAt).toEqual(slot.startsAt);
    expect((await slotNow(db, slot.id)).bookedCount).toBe(1);

    const events = await db
      .select()
      .from(appointmentEvents)
      .where(eq(appointmentEvents.appointmentId, a.id));
    expect(events.map((e) => e.event)).toEqual(["booked"]);
  });

  it("refuses a full time", async () => {
    const slot = await makeSlot(db, { capacity: 1 });
    await bookAppointment(db, { slotId: slot.id, ...person() }, NOW);
    await expect(bookAppointment(db, { slotId: slot.id, ...person() }, NOW)).rejects.toThrow(
      "That time has just been fully booked. Choose another time.",
    );
  });

  it("refuses closed, past and too distant times", async () => {
    const closed = await makeSlot(db, { isClosed: true });
    const past = await makeSlot(db, { at: atColombo("2026-12-04", "10:00") });
    const distant = await makeSlot(db, { at: atColombo("2027-01-20", "10:00") });
    for (const slot of [closed, past, distant]) {
      await expect(bookAppointment(db, { slotId: slot.id, ...person() }, NOW)).rejects.toThrow(
        "That time is not available. Choose another time.",
      );
    }
  });

  it("allows one open appointment per person per service, ignoring email case", async () => {
    const slot = await makeSlot(db);
    const later = await another(slot, atColombo("2026-12-09", "11:00"))(db);
    await bookAppointment(
      db,
      { slotId: slot.id, name: "Kavindi", email: "kavindi@example.com" },
      NOW,
    );

    await expect(
      bookAppointment(
        db,
        { slotId: later.id, name: "Kavindi", email: " KAVINDI@example.com " },
        NOW,
      ),
    ).rejects.toThrow("already has an appointment for this service");
  });

  it("refuses two appointments at overlapping times, at any office", async () => {
    const first = await makeSlot(db);
    const overlapping = await makeSlot(db, { at: atColombo("2026-12-08", "10:15") });
    const who = person();
    await bookAppointment(db, { slotId: first.id, ...who }, NOW);

    await expect(bookAppointment(db, { slotId: overlapping.id, ...who }, NOW)).rejects.toThrow(
      "You already have another appointment at that time.",
    );
  });

  it("finds an appointment only with the matching email", async () => {
    const slot = await makeSlot(db);
    const who = person();
    const a = await bookAppointment(db, { slotId: slot.id, ...who }, NOW);

    expect(await findForCitizen(db, a.reference.toLowerCase(), who.email.toUpperCase())).toEqual({
      id: a.id,
      reference: a.reference,
    });
    expect(await findForCitizen(db, a.reference, "someone.else@example.com")).toBeUndefined();
  });
});

describe("changing and cancelling", () => {
  it("moves an appointment and the places follow", async () => {
    const old = await makeSlot(db);
    const next = await another(old, atColombo("2026-12-09", "14:00"))(db);
    const a = await bookAppointment(db, { slotId: old.id, ...person() }, NOW);

    const moved = await rescheduleAppointment(db, a.id, next.id, NOW);
    expect(moved.startsAt).toEqual(next.startsAt);
    expect((await slotNow(db, old.id)).bookedCount).toBe(0);
    expect((await slotNow(db, next.id)).bookedCount).toBe(1);

    const details = await getAppointmentDetails(db, a.reference);
    expect(details?.events.map((e) => e.event)).toEqual(["booked", "rescheduled"]);
  });

  it("will not move into a full time or another service", async () => {
    const old = await makeSlot(db);
    const full = await another(old, atColombo("2026-12-09", "14:00"), { capacity: 1 })(db);
    const otherService = await makeSlot(db, { at: atColombo("2026-12-10", "09:00") });
    await bookAppointment(db, { slotId: full.id, ...person() }, NOW);
    const a = await bookAppointment(db, { slotId: old.id, ...person() }, NOW);

    await expect(rescheduleAppointment(db, a.id, full.id, NOW)).rejects.toThrow("fully booked");
    await expect(rescheduleAppointment(db, a.id, otherService.id, NOW)).rejects.toThrow(
      "Choose a time for the same service.",
    );
    expect((await slotNow(db, old.id)).bookedCount).toBe(1);
  });

  it("cancels, frees the place, and lets the person book again", async () => {
    const slot = await makeSlot(db, { capacity: 1 });
    const who = person();
    const a = await bookAppointment(db, { slotId: slot.id, ...who }, NOW);

    const cancelled = await cancelAppointment(db, a.id, NOW);
    expect(cancelled.status).toBe("cancelled");
    expect((await slotNow(db, slot.id)).bookedCount).toBe(0);
    await expect(cancelAppointment(db, a.id, NOW)).rejects.toThrow("can no longer be cancelled");

    await bookAppointment(db, { slotId: slot.id, ...who }, NOW);
    expect((await slotNow(db, slot.id)).bookedCount).toBe(1);
  });

  it("does not change appointments that have started", async () => {
    const slot = await makeSlot(db);
    const a = await bookAppointment(db, { slotId: slot.id, ...person() }, NOW);
    const later = new Date(slot.startsAt.getTime() + 60_000);

    await expect(cancelAppointment(db, a.id, later)).rejects.toBeInstanceOf(BookingError);
  });
});

describe("slots", () => {
  it("makes slots from the opening hours, once", async () => {
    const slot = await makeSlot(db, { at: atColombo("2027-06-01", "07:00"), capacity: 3 });
    const made = await ensureSlots(db, slot.officeId, slot.serviceId, "2026-12-07", 6);

    // Monday to Friday: 7 + 5 half-hour slots a day. Saturday: 6. Sunday: none.
    expect(made).toBe(5 * 12 + 6);
    expect(await ensureSlots(db, slot.officeId, slot.serviceId, "2026-12-07", 6)).toBe(0);
  });

  it("shows free times by day", async () => {
    const office = await makeOffice(db);
    const slot = await makeSlot(db, { officeId: office.id, capacity: 1 });
    await bookAppointment(db, { slotId: slot.id, ...person() }, NOW);

    const calendar = await getCalendar(db, office.id, slot.serviceId, "2026-12-08", NOW);
    expect(calendar.days[0]).toEqual({ date: "2026-12-07", free: 12 });
    expect(calendar.days.find((d) => d.date === "2026-12-08")?.free).toBe(11);
    expect(calendar.days.some((d) => d.date === "2026-12-13")).toBe(false);
    expect(calendar.date).toBe("2026-12-08");
    expect(calendar.slots.find((s) => s.id === slot.id)?.bookedCount).toBe(1);
  });

  it("lets a manager change places, but not below the bookings or over someone else's change", async () => {
    const slot = await makeSlot(db, { capacity: 3 });
    const manager = { id: crypto.randomUUID(), officeId: slot.officeId };
    await bookAppointment(db, { slotId: slot.id, ...person() }, NOW);
    await bookAppointment(db, { slotId: slot.id, ...person() }, NOW);

    await expect(
      updateSlot(
        db,
        { slotId: slot.id, capacity: 1, closed: false, version: 1 },
        { ...manager, id: "" as never },
      ),
    ).rejects.toThrow();
    const updated = await updateSlot(
      db,
      { slotId: slot.id, capacity: 5, closed: true, version: 1 },
      manager,
    );
    expect(updated).toMatchObject({ capacity: 5, isClosed: true, version: 2 });

    await expect(
      updateSlot(db, { slotId: slot.id, capacity: 1, closed: false, version: 1 }, manager),
    ).rejects.toThrow("Someone else changed this time");
    await expect(
      updateSlot(db, { slotId: slot.id, capacity: 1, closed: false, version: 2 }, manager),
    ).rejects.toThrow("cannot be lower than the number booked");
  });

  it("stops new bookings on a closed time but keeps existing ones", async () => {
    const slot = await makeSlot(db);
    const a = await bookAppointment(db, { slotId: slot.id, ...person() }, NOW);
    await updateSlot(
      db,
      { slotId: slot.id, capacity: 2, closed: true, version: 1 },
      { id: crypto.randomUUID(), officeId: slot.officeId },
    );

    await expect(bookAppointment(db, { slotId: slot.id, ...person() }, NOW)).rejects.toThrow(
      "That time is not available",
    );
    const [kept] = await db.select().from(appointments).where(eq(appointments.id, a.id));
    expect(kept.status).toBe("booked");
  });
});
