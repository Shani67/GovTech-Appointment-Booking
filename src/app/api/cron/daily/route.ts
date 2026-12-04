import { NextResponse } from "next/server";

import { getDb, isDemoMode } from "@/db";
import { officeServices, offices } from "@/db/schema";
import { fillDemoQueue } from "@/lib/booking/demo";
import { ensureSlots } from "@/lib/booking/slots";
import { now } from "@/lib/clock";
import { deleteExpiredSessions } from "@/lib/staff/auth";
import { colomboDate } from "@/lib/time";

/**
 * Runs every morning before offices open (see vercel.json): makes slots for the booking
 * window, fills today's demo queues, and deletes expired staff sessions.
 * Vercel sends CRON_SECRET as a bearer token; without the secret the job is disabled.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await getDb();
  const at = now();
  let slots = 0;
  for (const offer of await db.select().from(officeServices)) {
    slots += await ensureSlots(db, offer.officeId, offer.serviceId, colomboDate(at));
  }
  let visitors = 0;
  if (isDemoMode) {
    for (const office of await db.select({ id: offices.id }).from(offices)) {
      visitors += await fillDemoQueue(db, office.id, at);
    }
  }
  await deleteExpiredSessions(db);
  return NextResponse.json({ slots, visitors });
}
