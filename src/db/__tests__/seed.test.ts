// @vitest-environment node
import { count, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { NOW } from "@/test/fixtures";

import { createPgliteDb } from "../pglite";
import { appointments, offices, staffUsers } from "../schema";
import { DEMO_CITIZEN_EMAIL, seed } from "../seed";
import type { Db } from "../types";

let db: Db;
let close: () => Promise<void>;
beforeAll(async () => ({ db, close } = await createPgliteDb()), 30_000);
afterAll(() => close());

describe("demo data", () => {
  it("creates offices, staff, slots and a queue for today, and is safe to run again", async () => {
    const first = await seed(db, { staffPassword: "test-password", now: NOW });
    expect(first.created).toBe(true);
    expect(first.slots).toBeGreaterThan(1000);
    expect(first.visitors).toBeGreaterThan(0);

    const again = await seed(db, { staffPassword: "test-password", now: NOW });
    expect(again).toEqual({ created: false, slots: 0, visitors: 0 });

    expect((await db.select({ n: count() }).from(offices))[0].n).toBe(3);
    expect((await db.select({ n: count() }).from(staffUsers))[0].n).toBe(4);
    const nimal = await db
      .select({ status: appointments.status })
      .from(appointments)
      .where(eq(appointments.citizenEmail, DEMO_CITIZEN_EMAIL));
    expect(nimal.map((a) => a.status).sort()).toEqual(["booked", "completed"]);
  });
});
