"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { getDb } from "@/db";
import { bookAppointment } from "@/lib/booking/appointments";
import { BookingError } from "@/lib/booking/errors";
import { slotWithPlace } from "@/lib/booking/lookup";
import { now } from "@/lib/clock";
import { formValues, type FormState } from "@/lib/forms/types";
import { allowAppointment } from "@/lib/session";
import { colomboDate } from "@/lib/time";

const detailsSchema = z.object({
  slot: z.coerce.number().int().positive(),
  name: z
    .string()
    .trim()
    .min(1, "Enter your full name")
    .max(100, "Full name must be 100 characters or fewer"),
  email: z
    .string()
    .trim()
    .min(1, "Enter your email address")
    .max(254, "Email address must be 254 characters or fewer")
    .pipe(z.email("Enter an email address in the correct format, like name@example.com")),
});

export async function bookAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData);
  const parsed = detailsSchema.safeParse(values);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const field = String(issue.path[0]);
      errors[field] ??= issue.message;
    }
    return { errors, values };
  }

  const db = await getDb();
  const found = await slotWithPlace(db, parsed.data.slot);
  if (!found) redirect("/book?error=choose_service");
  const backToTimes = (code: string) =>
    `/book/time?service=${found.service.slug}&office=${found.office.slug}&date=${colomboDate(found.slot.startsAt)}&error=${code}`;

  let reference: string;
  try {
    const appointment = await bookAppointment(
      db,
      { slotId: found.slot.id, name: parsed.data.name, email: parsed.data.email },
      now(),
    );
    await allowAppointment(appointment.id);
    reference = appointment.reference;
  } catch (error) {
    if (!(error instanceof BookingError)) throw error;
    // The time went while they were typing: send them back to choose another.
    if (["full", "unavailable", "closed"].includes(error.code)) redirect(backToTimes(error.code));
    return { errors: { email: error.message }, values };
  }
  redirect(`/appointments/${reference}?booked=1`);
}
