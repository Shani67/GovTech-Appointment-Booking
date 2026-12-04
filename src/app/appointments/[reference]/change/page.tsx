import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { rescheduleAction } from "@/app/appointments/actions";
import { ErrorSummary } from "@/components/error-summary";
import { TimePicker } from "@/components/time-picker";
import { BackLink } from "@/components/ui";
import { getDb } from "@/db";
import { canChange } from "@/lib/booking/appointments";
import { errorFromQuery, param } from "@/lib/booking/messages";
import { getCalendar } from "@/lib/booking/slots";
import { now } from "@/lib/clock";
import { formatDateTime, isValidDate } from "@/lib/time";

import { loadOwnAppointment } from "../load";

export const metadata: Metadata = { title: "Choose a new time" };

type Props = {
  params: Promise<{ reference: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function ChangePage({ params, searchParams }: Props) {
  const { appointment: a, office, service } = await loadOwnAppointment((await params).reference);
  const at = now();
  if (!canChange(a, at)) redirect(`/appointments/${a.reference}?error=cannot_change`);

  const query = await searchParams;
  const requested = param(query.date);
  const calendar = await getCalendar(
    await getDb(),
    a.officeId,
    a.serviceId,
    isValidDate(requested) ? requested : undefined,
    at,
  );
  const error = errorFromQuery(param(query.error));

  return (
    <>
      <BackLink href={`/appointments/${a.reference}`} />
      <div className="mt-6">
        <ErrorSummary errors={error ? [{ href: "#slot", message: error.message }] : []} />
        <h1 className="mb-4 text-3xl font-bold sm:text-4xl">Choose a new time</h1>
        <p className="mb-8 max-w-2xl text-xl text-muted">
          {service.name} at {office.name}. Your current time is {formatDateTime(a.startsAt)}. It
          stays booked until you choose a new one.
        </p>
        <form action={rescheduleAction} noValidate>
          <input type="hidden" name="reference" value={a.reference} />
          {calendar.date && <input type="hidden" name="date" value={calendar.date} />}
          <TimePicker
            days={calendar.days}
            date={calendar.date}
            slots={calendar.slots}
            dayHref={(d) => `/appointments/${a.reference}/change?date=${d}`}
            now={at}
            error={error?.message}
            currentSlotId={a.slotId}
          />
          {calendar.date && (
            <button type="submit" className="btn btn-primary">
              Move my appointment
            </button>
          )}
        </form>
      </div>
    </>
  );
}
