import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { BackLink, DocumentList, Step, SummaryList } from "@/components/ui";
import { getDb } from "@/db";
import { slotWithPlace } from "@/lib/booking/lookup";
import { param } from "@/lib/booking/messages";
import { isBookable, placesLeft } from "@/lib/booking/slots";
import { now } from "@/lib/clock";
import { colomboDate, formatDate, formatTime } from "@/lib/time";

import { DetailsForm } from "./details-form";

export const metadata: Metadata = { title: "Check your appointment and enter your details" };
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function DetailsPage({ searchParams }: Props) {
  const params = await searchParams;
  const db = await getDb();
  const found = await slotWithPlace(db, Number(param(params.slot)));
  if (!found) {
    // No time was chosen. The time page sends its service, office and date along for this.
    const back = new URLSearchParams();
    for (const key of ["service", "office", "date"]) back.set(key, param(params[key]) ?? "");
    redirect(`/book/time?${back}&error=choose_slot`);
  }
  const { slot, office, service } = found;

  const timesHref = `/book/time?service=${service.slug}&office=${office.slug}&date=${colomboDate(slot.startsAt)}`;
  if (!isBookable(slot, now())) {
    redirect(`${timesHref}&error=${placesLeft(slot) === 0 ? "full" : "unavailable"}`);
  }

  return (
    <div className="max-w-2xl">
      <BackLink href={timesHref} />
      <div className="mt-6">
        <DetailsForm slotId={slot.id}>
          <h1 className="mb-6 text-3xl font-bold sm:text-4xl">
            <Step n={4} />
            Check your appointment
          </h1>
          <SummaryList
            rows={[
              { key: "Service", value: service.name, href: "/book", hiddenLabel: "service" },
              {
                key: "Office",
                value: `${office.name}\n${office.address}`,
                href: `/book/office?service=${service.slug}&office=${office.slug}`,
                hiddenLabel: "office",
              },
              {
                key: "Date and time",
                value: `${formatDate(slot.startsAt)}\n${formatTime(slot.startsAt)} (about ${service.durationMinutes} minutes)`,
                href: timesHref,
                hiddenLabel: "date and time",
              },
            ]}
          />
          <h2 className="mb-3 text-2xl font-bold">What to bring</h2>
          <div className="mb-8">
            <DocumentList text={service.whatToBring} />
          </div>
        </DetailsForm>
      </div>
    </div>
  );
}
