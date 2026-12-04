"use server";

import { redirect } from "next/navigation";

import { getDb } from "@/db";
import {
  cancelAppointment,
  findForCitizen,
  getAppointmentDetails,
  normaliseReference,
  rescheduleAppointment,
} from "@/lib/booking/appointments";
import { BookingError } from "@/lib/booking/errors";
import { now } from "@/lib/clock";
import { formValues, type FormState } from "@/lib/forms/types";
import { allowAppointment, canOpenAppointment } from "@/lib/session";

export async function findAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData);
  const errors: Record<string, string> = {};
  if (!values.reference?.trim()) errors.reference = "Enter your appointment reference";
  if (!values.email?.trim()) errors.email = "Enter your email address";
  if (Object.keys(errors).length > 0) return { errors, values };

  const found = await findForCitizen(await getDb(), values.reference, values.email);
  if (!found) {
    // One message for both cases, so the form does not reveal which references exist.
    return {
      errors: {
        reference: "We could not find an appointment with that reference and email address",
      },
      values,
    };
  }
  await allowAppointment(found.id);
  redirect(`/appointments/${found.reference}`);
}

/** Loads an appointment this browser may change, or sends the person to find it first. */
async function ownAppointment(reference: string) {
  const db = await getDb();
  const details = await getAppointmentDetails(db, normaliseReference(reference));
  if (!details || !(await canOpenAppointment(details.appointment.id))) redirect("/manage");
  return { db, appointment: details.appointment };
}

export async function rescheduleAction(formData: FormData) {
  const { reference = "", slot = "", date = "" } = formValues(formData);
  const { db, appointment } = await ownAppointment(reference);
  const back = `/appointments/${appointment.reference}/change?date=${encodeURIComponent(date)}`;
  if (!slot) redirect(`${back}&error=choose_slot`);

  try {
    await rescheduleAppointment(db, appointment.id, Number(slot), now());
  } catch (error) {
    if (error instanceof BookingError) redirect(`${back}&error=${error.code}`);
    throw error;
  }
  redirect(`/appointments/${appointment.reference}?moved=1`);
}

export async function cancelAction(formData: FormData) {
  const { reference = "" } = formValues(formData);
  const { db, appointment } = await ownAppointment(reference);
  try {
    await cancelAppointment(db, appointment.id, now());
  } catch (error) {
    if (error instanceof BookingError) {
      redirect(`/appointments/${appointment.reference}?error=${error.code}`);
    }
    throw error;
  }
  redirect(`/appointments/${appointment.reference}?cancelled=1`);
}
