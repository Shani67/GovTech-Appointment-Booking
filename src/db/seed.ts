import { and, asc, eq, gte, lt } from "drizzle-orm";

import { BOOKING_WINDOW_DAYS } from "@/lib/booking/config";
import { fillDemoQueue } from "@/lib/booking/demo";
import { ensureSlots } from "@/lib/booking/slots";
import { hashPassword } from "@/lib/staff/auth";
import { addDays, addMinutes, atColombo, colomboDate } from "@/lib/time";

import { appointments, officeServices, offices, services, slots, staffUsers } from "./schema";
import type { Db } from "./types";

export const DEMO_CITIZEN_EMAIL = "nimal.perera@example.com";

const OFFICES = [
  {
    slug: "lakeside-civic-centre",
    name: "Lakeside Civic Centre",
    address: "1 Town Hall Square, Lakeside",
    directions:
      "Enter by the main doors. The appointments desk is on the ground floor, on the left. Step-free access and a hearing loop are available.",
  },
  {
    slug: "northgate-service-point",
    name: "Northgate Service Point",
    address: "42 Station Road, Northgate",
    directions:
      "Next to the bus station. The service point is on the first floor; there is a lift.",
  },
  {
    slug: "harbour-road-office",
    name: "Harbour Road Office",
    address: "7 Harbour Road, Lakeside Port",
    directions:
      "Visitor parking is behind the building. Ring the bell at the side entrance for step-free access.",
  },
];

const SERVICES = [
  {
    slug: "identity-card-first-application",
    name: "Identity card: first application",
    summary: "Apply for your first resident identity card. We take your photo and fingerprints.",
    whatToBring:
      "Your birth certificate (original)\nA completed application form\nA letter from your Grama Niladhari confirming your address",
    durationMinutes: 30,
  },
  {
    slug: "identity-card-replacement",
    name: "Identity card: replacement",
    summary: "Replace a lost, damaged or out of date identity card.",
    whatToBring:
      "Your old identity card, or a police report if it was lost\nYour birth certificate (original)",
    durationMinutes: 20,
  },
  {
    slug: "passport-photo-and-fingerprints",
    name: "Passport: photo and fingerprints",
    summary: "Give your photo and fingerprints after applying for a passport online.",
    whatToBring: "Your online application reference\nYour identity card",
    durationMinutes: 15,
  },
  {
    slug: "certified-copy-of-a-birth-certificate",
    name: "Certified copy of a birth certificate",
    summary: "Get a certified copy of a birth certificate registered in Lakeside.",
    whatToBring: "Your identity card\nThe full name and date of birth on the certificate",
    durationMinutes: 15,
  },
  {
    slug: "property-tax-enquiry",
    name: "Property tax enquiry",
    summary: "Talk to an officer about your property tax bill, a payment plan or a reduction.",
    whatToBring: "Your latest property tax bill\nYour identity card",
    durationMinutes: 30,
  },
];

/** Counters per service at each office (by index). Not every office offers every service. */
const OFFERS: Record<number, Record<number, number>> = {
  0: { 0: 3, 1: 2, 2: 2, 3: 2, 4: 1 },
  1: { 0: 2, 1: 1, 3: 1 },
  2: { 1: 1, 2: 1, 4: 2 },
};

/**
 * Demo data for the fictional Lakeside Municipal Council. The first run creates offices,
 * services and staff. Every run tops up slots for the booking window and today's queue,
 * so it is safe to run on every deploy.
 */
export async function seed(
  db: Db,
  { staffPassword, now = new Date() }: { staffPassword: string; now?: Date },
): Promise<{ created: boolean; slots: number; visitors: number }> {
  const [existing] = await db.select({ id: staffUsers.id }).from(staffUsers).limit(1);
  const created = !existing;
  if (created) await createOfficesServicesAndStaff(db, staffPassword);

  const today = colomboDate(now);
  let made = 0;
  for (const offer of await db.select().from(officeServices)) {
    // From a week ago, so the demo citizen can have a past appointment.
    made += await ensureSlots(
      db,
      offer.officeId,
      offer.serviceId,
      addDays(today, -7),
      BOOKING_WINDOW_DAYS + 7,
    );
  }

  if (created) await giveDemoCitizenAppointments(db, now);

  let visitors = 0;
  for (const office of await db.select({ id: offices.id }).from(offices)) {
    visitors += await fillDemoQueue(db, office.id, now);
  }
  return { created, slots: made, visitors };
}

async function createOfficesServicesAndStaff(db: Db, staffPassword: string) {
  const o = await db.insert(offices).values(OFFICES).returning();
  const s = await db.insert(services).values(SERVICES).returning();
  await db.insert(officeServices).values(
    Object.entries(OFFERS).flatMap(([oi, list]) =>
      Object.entries(list).map(([si, counters]) => ({
        officeId: o[Number(oi)].id,
        serviceId: s[Number(si)].id,
        counters,
      })),
    ),
  );

  const passwordHash = await hashPassword(staffPassword);
  await db.insert(staffUsers).values([
    {
      email: "officer@council.example",
      name: "Ayesha Fernando",
      role: "officer",
      officeId: o[0].id,
      passwordHash,
    },
    {
      email: "manager@council.example",
      name: "Ravi Kumaran",
      role: "manager",
      officeId: o[0].id,
      passwordHash,
    },
    {
      email: "northgate.officer@council.example",
      name: "Malini Senanayake",
      role: "officer",
      officeId: o[1].id,
      passwordHash,
    },
    {
      email: "harbour.manager@council.example",
      name: "Suresh de Silva",
      role: "manager",
      officeId: o[2].id,
      passwordHash,
    },
  ]);
}

/** One completed appointment last week and one coming up, for Nimal Perera. */
async function giveDemoCitizenAppointments(db: Db, now: Date) {
  const [office] = await db.select().from(offices).where(eq(offices.slug, OFFICES[0].slug));
  const firstFreeSlot = async (serviceSlug: string, from: Date) => {
    const [slot] = await db
      .select({ id: slots.id, startsAt: slots.startsAt })
      .from(slots)
      .innerJoin(services, eq(services.id, slots.serviceId))
      .where(
        and(
          eq(slots.officeId, office.id),
          eq(services.slug, serviceSlug),
          gte(slots.startsAt, from),
          lt(slots.bookedCount, slots.capacity),
        ),
      )
      .orderBy(asc(slots.startsAt))
      .limit(1);
    return slot;
  };

  const today = colomboDate(now);
  const pastSlot = await firstFreeSlot(SERVICES[3].slug, atColombo(addDays(today, -6), "10:00"));
  const nextSlot = await firstFreeSlot(SERVICES[1].slug, atColombo(addDays(today, 3), "09:00"));
  const citizen = { citizenName: "Nimal Perera", citizenEmail: DEMO_CITIZEN_EMAIL };

  await db.transaction(async (tx) => {
    if (pastSlot) {
      const [past] = await tx
        .insert(appointments)
        .values({ ...citizen, slotId: pastSlot.id } as typeof appointments.$inferInsert)
        .returning();
      const s = past.startsAt;
      await tx
        .update(appointments)
        .set({
          status: "checked_in",
          checkedInAt: addMinutes(s, -8),
          queueDate: colomboDate(s),
          queueNumber: 4,
        })
        .where(eq(appointments.id, past.id));
      const [officer] = await tx
        .select({ id: staffUsers.id })
        .from(staffUsers)
        .where(eq(staffUsers.email, "officer@council.example"));
      await tx
        .update(appointments)
        .set({ status: "serving", calledAt: addMinutes(s, 2), servedBy: officer.id })
        .where(eq(appointments.id, past.id));
      await tx
        .update(appointments)
        .set({ status: "completed", completedAt: addMinutes(s, 14) })
        .where(eq(appointments.id, past.id));
    }
    if (nextSlot) {
      await tx
        .insert(appointments)
        .values({ ...citizen, slotId: nextSlot.id } as typeof appointments.$inferInsert);
    }
  });
}
