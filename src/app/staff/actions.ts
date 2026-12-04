"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { getDb, isDemoMode } from "@/db";
import { fillDemoQueue } from "@/lib/booking/demo";
import { BookingError } from "@/lib/booking/errors";
import { callNext, checkIn, completeAppointment, markMissed, ticket } from "@/lib/booking/queue";
import { updateSlot } from "@/lib/booking/slots";
import { now } from "@/lib/clock";
import { formValues, type FormState } from "@/lib/forms/types";
import { authenticate, createSession, deleteSession } from "@/lib/staff/auth";
import {
  clearStaffToken,
  getStaffToken,
  requireManager,
  requireStaff,
  setStaffToken,
} from "@/lib/session";

export async function signInAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData);
  const errors: Record<string, string> = {};
  if (!values.email?.trim()) errors.email = "Enter your email address";
  if (!values.password) errors.password = "Enter your password";
  if (Object.keys(errors).length > 0) return { errors, values: { email: values.email ?? "" } };

  const db = await getDb();
  const staff = await authenticate(db, values.email, values.password);
  if (!staff) {
    // One message for both cases, so the form does not reveal which emails have accounts.
    return {
      errors: { email: "Enter a correct email address and password" },
      values: { email: values.email },
    };
  }

  await setStaffToken(await createSession(db, staff.id));
  redirect("/staff");
}

export async function signOutAction() {
  const token = await getStaffToken();
  if (token) await deleteSession(await getDb(), token);
  await clearStaffToken();
  redirect("/staff/sign-in");
}

/** Runs a queue action and returns to the queue with a short, PII-free result in the URL. */
async function queueStep(
  work: () => Promise<{ done: string; reference?: string; ticket?: string | null } | null>,
) {
  let query: URLSearchParams;
  try {
    const result = await work();
    query = new URLSearchParams(
      Object.entries(result ?? { done: "nobody" }).filter((e): e is [string, string] => !!e[1]),
    );
  } catch (error) {
    if (!(error instanceof BookingError)) throw error;
    query = new URLSearchParams({
      error: error.code,
      ...(error.reference && { reference: error.reference }),
    });
  }
  redirect(`/staff?${query}`);
}

const id = (formData: FormData) => z.coerce.number().int().positive().parse(formData.get("id"));

export async function checkInAction(formData: FormData) {
  const staff = await requireStaff();
  const reference = String(formData.get("reference") ?? "").trim();
  if (!reference) redirect("/staff?error=enter_reference");
  await queueStep(async () => {
    const a = await checkIn(await getDb(), reference, staff, staff.officeId, now());
    return { done: "checked_in", reference: a.reference, ticket: ticket(a.queueNumber) };
  });
}

export async function callNextAction() {
  const staff = await requireStaff();
  await queueStep(async () => {
    const a = await callNext(await getDb(), staff, now());
    return a && { done: "called", reference: a.reference, ticket: ticket(a.queueNumber) };
  });
}

export async function completeAction(formData: FormData) {
  const staff = await requireStaff();
  await queueStep(async () => {
    const a = await completeAppointment(await getDb(), id(formData), staff, now());
    return { done: "completed", reference: a.reference, ticket: ticket(a.queueNumber) };
  });
}

export async function missedAction(formData: FormData) {
  const staff = await requireStaff();
  await queueStep(async () => {
    const a = await markMissed(await getDb(), id(formData), staff, now());
    return { done: "missed", reference: a.reference };
  });
}

export async function demoVisitorsAction() {
  const staff = await requireStaff();
  if (!isDemoMode) redirect("/staff");
  const added = await fillDemoQueue(await getDb(), staff.officeId, now(), { force: true });
  redirect(`/staff?done=demo&added=${added}`);
}

const slotSchema = z.object({
  id: z.coerce.number().int().positive(),
  version: z.coerce.number().int().positive(),
  capacity: z.coerce.number().int().min(0).max(50),
  closed: z.string().optional(),
  service: z.string().max(100),
  date: z.string().max(10),
});

export async function updateSlotAction(formData: FormData) {
  const manager = await requireManager();
  const values = formValues(formData);
  const back = (extra: Record<string, string>) =>
    `/staff/slots?${new URLSearchParams({ service: values.service ?? "", date: values.date ?? "", ...extra })}`;

  const parsed = slotSchema.safeParse(values);
  if (!parsed.success) redirect(back({ error: "capacity", slot: values.id ?? "" }));
  try {
    await updateSlot(
      await getDb(),
      {
        slotId: parsed.data.id,
        capacity: parsed.data.capacity,
        closed: parsed.data.closed === "1",
        version: parsed.data.version,
      },
      manager,
    );
  } catch (error) {
    if (error instanceof BookingError)
      redirect(back({ error: error.code, slot: String(parsed.data.id) }));
    throw error;
  }
  redirect(back({ saved: String(parsed.data.id) }));
}
