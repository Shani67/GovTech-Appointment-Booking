import type { Metadata } from "next";
import Link from "next/link";

import { DocumentList, StatusMessage, StatusTag, SummaryList } from "@/components/ui";
import { canChange, isOpen } from "@/lib/booking/appointments";
import { bookingMessage, isBookingErrorCode } from "@/lib/booking/errors";
import { param } from "@/lib/booking/messages";
import { ticket } from "@/lib/booking/queue";
import { now } from "@/lib/clock";
import { formatDate, formatDateTime, formatTime } from "@/lib/time";

import { loadOwnAppointment } from "./load";

type Props = {
  params: Promise<{ reference: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `Appointment ${decodeURIComponent((await params).reference).toUpperCase()}` };
}

const eventLabels: Record<string, string> = {
  booked: "Booked",
  rescheduled: "Moved to a new time",
  checked_in: "Arrived and checked in",
  serving: "Called to a counter",
  completed: "Completed",
  cancelled: "Cancelled",
  no_show: "Marked as missed",
};

export default async function AppointmentPage({ params, searchParams }: Props) {
  const {
    appointment: a,
    office,
    service,
    events,
  } = await loadOwnAppointment((await params).reference);
  const query = await searchParams;
  const error = param(query.error);
  const changeable = canChange(a, now());

  return (
    <div className="max-w-2xl">
      {query.booked ? (
        <div className="panel-confirmation">
          <h1 className="mb-4 text-3xl font-bold sm:text-4xl">Appointment booked</h1>
          <p className="text-2xl">
            Your reference is
            <br />
            <strong className="text-3xl" data-testid="reference">
              {a.reference}
            </strong>
          </p>
        </div>
      ) : (
        <>
          <Link href="/" className="back-link">
            Back to the start
          </Link>
          <h1 className="mt-6 mb-6 text-3xl font-bold sm:text-4xl">
            Appointment <span data-testid="reference">{a.reference}</span>
          </h1>
        </>
      )}

      {query.moved && (
        <StatusMessage>Your appointment has moved to {formatDateTime(a.startsAt)}.</StatusMessage>
      )}
      {query.cancelled && (
        <StatusMessage>
          Your appointment has been cancelled. The time is free for someone else.
        </StatusMessage>
      )}
      {isBookingErrorCode(error) && (
        <StatusMessage kind="error">{bookingMessage(error)}</StatusMessage>
      )}

      {query.booked && (
        <p className="mb-6">
          Keep your reference. You need it, with your email address, to change or cancel your
          appointment. We have not sent an email, because this is a demo.
        </p>
      )}

      <SummaryList
        rows={[
          { key: "Status", value: <StatusTag status={a.status} /> },
          ...(a.queueNumber ? [{ key: "Ticket number", value: ticket(a.queueNumber) }] : []),
          { key: "Name", value: a.citizenName },
          { key: "Service", value: service.name },
          { key: "Date", value: formatDate(a.startsAt) },
          {
            key: "Time",
            value: `${formatTime(a.startsAt)} (about ${service.durationMinutes} minutes)`,
          },
          { key: "Office", value: `${office.name}\n${office.address}` },
        ]}
      />

      {changeable && (
        <ul className="mb-10 flex flex-wrap items-center gap-x-8 gap-y-4">
          <li>
            <Link href={`/appointments/${a.reference}/change`} className="btn btn-secondary">
              Change the time
            </Link>
          </li>
          <li>
            <Link
              href={`/appointments/${a.reference}/cancel`}
              className="link font-bold text-danger"
            >
              Cancel this appointment
            </Link>
          </li>
        </ul>
      )}

      {isOpen(a) && (
        <>
          <h2 className="mb-3 text-2xl font-bold">What to bring</h2>
          <div className="mb-8">
            <DocumentList text={service.whatToBring} />
          </div>
          <h2 className="mb-3 text-2xl font-bold">On the day</h2>
          <p className="mb-4">
            Arrive 10 minutes early and give your reference, {a.reference}, at the reception desk.
            You will get a ticket number and be called to a counter.
          </p>
          {office.directions && <p className="mb-8">{office.directions}</p>}
        </>
      )}

      <h2 className="mb-4 text-2xl font-bold">History</h2>
      <ol className="timeline">
        {events.map((e) => (
          <li key={e.id}>
            <p className="font-bold">
              {eventLabels[e.event] ?? e.event}
              {e.event === "rescheduled" && e.details?.from && e.details?.to && (
                <span className="font-normal">
                  {" "}
                  from {formatDateTime(new Date(String(e.details.from)))} to{" "}
                  {formatDateTime(new Date(String(e.details.to)))}
                </span>
              )}
              {e.details?.queue_number && (
                <span className="font-normal">
                  {" "}
                  (ticket {ticket(Number(e.details.queue_number))})
                </span>
              )}
            </p>
            <p className="text-base text-muted">
              {formatDateTime(e.createdAt)}
              {e.staffName && `, by ${e.staffName}`}
            </p>
          </li>
        ))}
      </ol>
    </div>
  );
}
