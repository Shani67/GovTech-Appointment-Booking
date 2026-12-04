import "server-only";

import { notFound, redirect } from "next/navigation";

import { getDb } from "@/db";
import { getAppointmentDetails, normaliseReference } from "@/lib/booking/appointments";
import { canOpenAppointment } from "@/lib/session";

/** The appointment, if this browser may see it. Otherwise ask for the reference and email. */
export async function loadOwnAppointment(reference: string) {
  const ref = normaliseReference(decodeURIComponent(reference));
  if (!/^APT-\d{6}$/.test(ref)) notFound();
  const details = await getAppointmentDetails(await getDb(), ref);
  if (!details || !(await canOpenAppointment(details.appointment.id))) {
    redirect(`/manage?reference=${ref}`);
  }
  return details;
}
