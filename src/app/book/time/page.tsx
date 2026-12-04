import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { ErrorSummary } from "@/components/error-summary";
import { TimePicker } from "@/components/time-picker";
import { BackLink, Step } from "@/components/ui";
import { getDb } from "@/db";
import { officeOffering, serviceBySlug } from "@/lib/booking/lookup";
import { errorFromQuery, param } from "@/lib/booking/messages";
import { getCalendar } from "@/lib/booking/slots";
import { now } from "@/lib/clock";
import { isValidDate } from "@/lib/time";

export const metadata: Metadata = { title: "Choose a time" };
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function ChooseTimePage({ searchParams }: Props) {
  const params = await searchParams;
  const db = await getDb();
  const service = await serviceBySlug(db, param(params.service));
  if (!service) redirect("/book?error=choose_service");
  const office = await officeOffering(db, param(params.office), service.id);
  if (!office) redirect(`/book/office?service=${service.slug}&error=choose_office`);

  const requested = param(params.date);
  const at = now();
  const calendar = await getCalendar(
    db,
    office.id,
    service.id,
    isValidDate(requested) ? requested : undefined,
    at,
  );
  const error = errorFromQuery(param(params.error));
  const base = `/book/time?service=${service.slug}&office=${office.slug}`;

  return (
    <>
      <BackLink href={`/book/office?service=${service.slug}&office=${office.slug}`} />
      <div className="mt-6">
        <ErrorSummary errors={error ? [{ href: "#slot", message: error.message }] : []} />
        <h1 className="mb-4 text-3xl font-bold sm:text-4xl">
          <Step n={3} />
          Choose a time
        </h1>
        <p className="mb-8 max-w-2xl text-xl text-muted">
          {service.name} at {office.name}. Appointments take about {service.durationMinutes}{" "}
          minutes.
        </p>
        <form method="get" action="/book/details" noValidate>
          <input type="hidden" name="service" value={service.slug} />
          <input type="hidden" name="office" value={office.slug} />
          {calendar.date && <input type="hidden" name="date" value={calendar.date} />}
          <TimePicker
            days={calendar.days}
            date={calendar.date}
            slots={calendar.slots}
            dayHref={(d) => `${base}&date=${d}`}
            now={at}
            error={error?.message}
          />
          {calendar.date && (
            <button type="submit" className="btn btn-primary">
              Continue
            </button>
          )}
        </form>
      </div>
    </>
  );
}
