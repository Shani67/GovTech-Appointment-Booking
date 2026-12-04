// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createPgliteDb } from "@/db/pglite";
import type { Slot } from "@/db/schema";
import type { Db } from "@/db/types";
import { makeSlot, makeStaff, NOW } from "@/test/fixtures";
import { atColombo } from "@/lib/time";

import { bookAppointment } from "../appointments";
import { fillDemoQueue } from "../demo";
import { callNext, checkIn, completeAppointment, getTodayQueue, markMissed } from "../queue";

let db: Db;
let close: () => Promise<void>;
beforeAll(async () => ({ db, close } = await createPgliteDb()));
afterAll(() => close());

const EARLY = atColombo("2026-12-07", "07:00");
let slot: Slot;
let officer: { id: string; officeId: number };
let n = 0;

beforeEach(async () => {
  // Today at 9am. People book at 7am, and arrive around 8am (NOW).
  slot = await makeSlot(db, { at: atColombo("2026-12-07", "09:00"), capacity: 5 });
  officer = await makeStaff(db, slot.officeId);
});

const book = (name: string, slotId = slot.id) =>
  bookAppointment(db, { slotId, name, email: `queue${++n}@example.com` }, EARLY);

describe("check-in queue", () => {
  it("gives ticket numbers in arrival order", async () => {
    const first = await book("First");
    const second = await book("Second");

    expect((await checkIn(db, second.reference, officer, slot.officeId, NOW)).queueNumber).toBe(1);
    expect(
      (await checkIn(db, first.reference.toLowerCase(), officer, slot.officeId, NOW)).queueNumber,
    ).toBe(2);
    await expect(checkIn(db, first.reference, officer, slot.officeId, NOW)).rejects.toThrow(
      "is not waiting to check in",
    );

    const queue = await getTodayQueue(db, slot.officeId, NOW);
    expect(queue.waiting.map((r) => r.appointment.citizenName)).toEqual(["Second", "First"]);
  });

  it("only checks in today's appointments at this office", async () => {
    const tomorrow = await makeSlot(db, {
      at: atColombo("2026-12-08", "09:00"),
      officeId: slot.officeId,
      serviceId: slot.serviceId,
    });
    const elsewhere = await makeSlot(db, { at: atColombo("2026-12-07", "11:00") });
    const a = await book("Tomorrow", tomorrow.id);
    const b = await book("Elsewhere", elsewhere.id);

    await expect(checkIn(db, a.reference, officer, slot.officeId, NOW)).rejects.toThrow(
      "not today",
    );
    await expect(checkIn(db, b.reference, officer, slot.officeId, NOW)).rejects.toThrow(
      `No appointment ${b.reference} was found at this office.`,
    );
  });

  it("calls the lowest ticket, one person per officer at a time", async () => {
    const first = await book("First");
    const second = await book("Second");
    await checkIn(db, first.reference, officer, slot.officeId, NOW);
    await checkIn(db, second.reference, officer, slot.officeId, NOW);

    const called = await callNext(db, officer, NOW);
    expect(called).toMatchObject({ id: first.id, status: "serving", servedBy: officer.id });
    await expect(callNext(db, officer, NOW)).rejects.toThrow("already serving someone");

    await completeAppointment(db, first.id, officer, NOW);
    expect((await callNext(db, officer, NOW))?.id).toBe(second.id);
  });

  it("returns nothing when nobody is waiting", async () => {
    expect(await callNext(db, officer, NOW)).toBeNull();
  });

  it("marks late citizens as missed, keeping their place used", async () => {
    const a = await book("Late");
    await expect(markMissed(db, a.id, officer, NOW)).rejects.toThrow("has not started yet");
    const missed = await markMissed(db, a.id, officer, atColombo("2026-12-07", "09:30"));
    expect(missed.status).toBe("no_show");
  });

  it("does not let staff act on another office's appointments", async () => {
    const a = await book("Someone");
    const stranger = await makeStaff(db, (await makeSlot(db)).officeId);
    await expect(markMissed(db, a.id, stranger, atColombo("2026-12-07", "10:00"))).rejects.toThrow(
      "was found at this office",
    );
  });

  it("fills an empty queue with demo visitors once", async () => {
    const officeOnly = await makeSlot(db, { at: atColombo("2027-03-01", "09:00") });
    const added = await fillDemoQueue(db, officeOnly.officeId, NOW);
    expect(added).toBeGreaterThan(0);
    expect(await fillDemoQueue(db, officeOnly.officeId, NOW)).toBe(0);
    expect(await fillDemoQueue(db, officeOnly.officeId, NOW, { force: true })).toBeGreaterThan(0);
  });
});
