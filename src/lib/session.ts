import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { getDb } from "@/db";
import { ACCESS_TTL_DAYS, decodeAccess, grantAccess } from "@/lib/citizen-access";
import { getSessionStaff, SESSION_TTL_HOURS, type StaffMember } from "@/lib/staff/auth";

export const ACCESS_COOKIE = "apt_access";
export const STAFF_COOKIE = "apt_staff_session";

const base = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
};

/** Lets this browser open the appointment's page from now on. */
export async function allowAppointment(id: number) {
  const store = await cookies();
  store.set(ACCESS_COOKIE, grantAccess(store.get(ACCESS_COOKIE)?.value, id), {
    ...base,
    maxAge: ACCESS_TTL_DAYS * 24 * 60 * 60,
  });
}

export async function canOpenAppointment(id: number): Promise<boolean> {
  return decodeAccess((await cookies()).get(ACCESS_COOKIE)?.value).includes(id);
}

export async function setStaffToken(token: string) {
  (await cookies()).set(STAFF_COOKIE, token, {
    ...base,
    sameSite: "strict",
    maxAge: SESSION_TTL_HOURS * 60 * 60,
  });
}

export async function getStaffToken() {
  return (await cookies()).get(STAFF_COOKIE)?.value;
}

export async function clearStaffToken() {
  (await cookies()).delete(STAFF_COOKIE);
}

export async function currentStaff(): Promise<StaffMember | undefined> {
  return getSessionStaff(await getDb(), await getStaffToken());
}

/** Use at the top of every staff page and action. */
export async function requireStaff(): Promise<StaffMember> {
  const staff = await currentStaff();
  if (!staff) redirect("/staff/sign-in");
  return staff;
}

export async function requireManager(): Promise<StaffMember> {
  const staff = await requireStaff();
  if (staff.role !== "manager") redirect("/staff?error=managers_only");
  return staff;
}
