import { and, eq } from "drizzle-orm";

import { officeServices, offices, services, slots } from "@/db/schema";
import type { Db } from "@/db/types";

export async function serviceBySlug(db: Db, slug: string | undefined) {
  if (!slug) return undefined;
  const [service] = await db.select().from(services).where(eq(services.slug, slug));
  return service;
}

export async function officesFor(db: Db, serviceId: number) {
  return db
    .select({ office: offices })
    .from(officeServices)
    .innerJoin(offices, eq(offices.id, officeServices.officeId))
    .where(eq(officeServices.serviceId, serviceId))
    .orderBy(offices.name)
    .then((rows) => rows.map((r) => r.office));
}

/** The office, only if it offers the service. */
export async function officeOffering(db: Db, slug: string | undefined, serviceId: number) {
  if (!slug) return undefined;
  const [row] = await db
    .select({ office: offices })
    .from(offices)
    .innerJoin(
      officeServices,
      and(eq(officeServices.officeId, offices.id), eq(officeServices.serviceId, serviceId)),
    )
    .where(eq(offices.slug, slug));
  return row?.office;
}

export async function slotWithPlace(db: Db, slotId: number) {
  if (!Number.isSafeInteger(slotId)) return undefined;
  const [row] = await db
    .select({ slot: slots, office: offices, service: services })
    .from(slots)
    .innerJoin(offices, eq(offices.id, slots.officeId))
    .innerJoin(services, eq(services.id, slots.serviceId))
    .where(eq(slots.id, slotId));
  return row;
}
