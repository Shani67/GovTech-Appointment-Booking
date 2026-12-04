// @vitest-environment node
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createPgliteDb } from "@/db/pglite";
import type { Db } from "@/db/types";
import { another, makeSlot, makeStaff, rowsOf, slotNow } from "@/test/fixtures";
import { atColombo } from "@/lib/time";

/*
 * These tests skip the app and write SQL directly, to show that PostgreSQL itself
 * refuses bad data, whatever code (or person) sends it.
 */

let db: Db;
let close: () => Promise<void>;
beforeAll(async () => ({ db, close } = await createPgliteDb()));
afterAll(() => close());

let n = 0;
const insert = (slotId: number, email = `p${++n}@example.com`) =>
  db.execute(sql`insert into appointments (citizen_name, citizen_email, slot_id)
    values ('Test person', ${email}, ${slotId}) returning id`);

async function refused(rule: string, write: () => Promise<unknown>) {
  let error: unknown;
  try {
    await write();
  } catch (e) {
    error = e;
  }
  const text = [error as Error, (error as { cause?: Error })?.cause]
    .map((e) => e?.message ?? "")
    .join(" ");
  expect(text, `expected the database to refuse with ${rule}`).toContain(rule);
}

describe("database rules", () => {
  it("never lets a slot be overbooked", async () => {
    const slot = await makeSlot(db, { capacity: 2 });
    await insert(slot.id);
    await insert(slot.id);
    await refused("slots_booked_within_capacity", () => insert(slot.id));
    expect((await slotNow(db, slot.id)).bookedCount).toBe(2);
  });

  it("never lets capacity drop below the bookings", async () => {
    const slot = await makeSlot(db, { capacity: 2 });
    await insert(slot.id);
    await insert(slot.id);
    await refused("slots_booked_within_capacity", () =>
      db.execute(sql`update slots set capacity = 1 where id = ${slot.id}`),
    );
  });

  it("keeps booked_count right through cancellations, moves and deletes", async () => {
    const slot = await makeSlot(db, { capacity: 3 });
    const other = await another(slot, atColombo("2026-12-08", "15:00"))(db);
    await insert(slot.id, "a@example.com");
    await insert(slot.id, "b@example.com");
    await db.execute(sql`update appointments set status = 'cancelled', cancelled_at = now()
      where citizen_email = 'a@example.com'`);
    expect((await slotNow(db, slot.id)).bookedCount).toBe(1);

    await db.execute(
      sql`update appointments set slot_id = ${other.id} where citizen_email = 'b@example.com'`,
    );
    expect((await slotNow(db, slot.id)).bookedCount).toBe(0);
    expect((await slotNow(db, other.id)).bookedCount).toBe(1);

    await db.execute(sql`delete from appointments where citizen_email = 'b@example.com'`);
    expect((await slotNow(db, other.id)).bookedCount).toBe(0);
  });

  it("copies the office, service and times from the slot, whatever is sent", async () => {
    const slot = await makeSlot(db);
    const result = await db.execute(sql`insert into appointments
      (citizen_name, citizen_email, slot_id, office_id, starts_at, ends_at)
      values ('Test', 'copy@example.com', ${slot.id}, 999999, '2030-01-01', '2030-01-02')
      returning office_id, starts_at`);
    const [row] = rowsOf<{ office_id: number; starts_at: Date | string }>(result);
    expect(row.office_id).toBe(slot.officeId);
    expect(new Date(row.starts_at)).toEqual(slot.startsAt);
  });

  it("allows one open appointment per person per service", async () => {
    const slot = await makeSlot(db);
    const later = await another(slot, atColombo("2026-12-10", "10:00"))(db);
    await insert(slot.id, "same@example.com");
    await refused("appointments_one_open_per_service", () => insert(later.id, "same@example.com"));
  });

  it("refuses overlapping appointments for one person", async () => {
    await insert((await makeSlot(db)).id, "busy@example.com");
    const overlapping = await makeSlot(db, { at: atColombo("2026-12-08", "10:20") });
    await refused("appointments_no_overlap", () => insert(overlapping.id, "busy@example.com"));
  });

  it("refuses closed slots and badly formed emails", async () => {
    await refused("slot_closed", async () => insert((await makeSlot(db, { isClosed: true })).id));
    const slot = await makeSlot(db);
    await refused("appointments_email_check", () => insert(slot.id, "Upper@Example.com"));
    await refused("appointments_email_check", () => insert(slot.id, "not-an-email"));
  });

  it("only allows real status changes", async () => {
    const slot = await makeSlot(db);
    await insert(slot.id, "status@example.com");
    const where = sql`where citizen_email = 'status@example.com'`;
    await refused("invalid_status", () =>
      db.execute(sql`update appointments set status = 'completed', completed_at = now() ${where}`),
    );
    await refused("appointments_queue_check", () =>
      db.execute(sql`update appointments set status = 'checked_in' ${where}`),
    );
    await refused("appointments_cancelled_check", () =>
      db.execute(sql`update appointments set status = 'cancelled' ${where}`),
    );
  });

  it("never lets slots for one service overlap, or exist for a service the office does not offer", async () => {
    const slot = await makeSlot(db);
    await refused("slots_no_overlap", () =>
      db.execute(sql`insert into slots (office_id, service_id, starts_at, ends_at, capacity)
        values (${slot.officeId}, ${slot.serviceId}, ${atColombo("2026-12-08", "10:15")}, ${atColombo("2026-12-08", "10:45")}, 1)`),
    );
    const elsewhere = await makeSlot(db);
    await refused("slots_office_service_fk", () =>
      db.execute(sql`insert into slots (office_id, service_id, starts_at, ends_at, capacity)
        values (${slot.officeId}, ${elsewhere.serviceId}, ${atColombo("2026-12-20", "10:00")}, ${atColombo("2026-12-20", "10:30")}, 1)`),
    );
  });

  it("records who made each change", async () => {
    const slot = await makeSlot(db);
    const officer = await makeStaff(db, slot.officeId);
    await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.actor_id', ${officer.id}, true)`);
      await tx.execute(sql`insert into appointments (citizen_name, citizen_email, slot_id)
        values ('Test', 'actor@example.com', ${slot.id})`);
    });
    const result = await db.execute(sql`select e.actor_staff_id from appointment_events e
      join appointments a on a.id = e.appointment_id where a.citizen_email = 'actor@example.com'`);
    const rows = rowsOf<{ actor_staff_id: string }>(result);
    expect(rows).toEqual([{ actor_staff_id: officer.id }]);
  });
});
