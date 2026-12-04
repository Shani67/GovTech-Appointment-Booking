import type { Metadata } from "next";
import Link from "next/link";

import { ErrorSummary } from "@/components/error-summary";
import { StaffBar } from "@/components/staff-bar";
import { ErrorMessage, StatusMessage } from "@/components/ui";
import { getDb, isDemoMode } from "@/db";
import { bookingMessage, isBookingErrorCode } from "@/lib/booking/errors";
import { param } from "@/lib/booking/messages";
import { getTodayQueue, ticket } from "@/lib/booking/queue";
import { now } from "@/lib/clock";
import { requireStaff } from "@/lib/session";
import { formatDate, formatTime } from "@/lib/time";

import {
  callNextAction,
  checkInAction,
  completeAction,
  demoVisitorsAction,
  missedAction,
} from "./actions";

export const metadata: Metadata = { title: "Today's queue" };
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

function resultMessage(query: Record<string, string | string[] | undefined>) {
  const ref = /^APT-\d{6}$/.test(param(query.reference) ?? "") ? param(query.reference) : undefined;
  const t = /^\d{3}$/.test(param(query.ticket) ?? "") ? param(query.ticket) : undefined;
  const added = Number(param(query.added) ?? 0);
  switch (param(query.done)) {
    case "checked_in":
      return `${ref} is checked in. Ticket number ${t}.`;
    case "called":
      return `Call ticket ${t} to your counter (${ref}).`;
    case "nobody":
      return "Nobody is waiting.";
    case "completed":
      return `Ticket ${t} is complete.`;
    case "missed":
      return `${ref} is marked as missed.`;
    case "demo":
      return added > 0
        ? `Added ${added} demo appointments for today.`
        : "There are no free times left today to add demo appointments to.";
  }
}

const Small = ({ children, danger }: { children: React.ReactNode; danger?: boolean }) => (
  <button
    type="submit"
    className={`cursor-pointer font-bold underline underline-offset-2 ${danger ? "text-danger" : "text-link"}`}
  >
    {children}
  </button>
);

export default async function QueuePage({ searchParams }: Props) {
  const staff = await requireStaff();
  const query = await searchParams;
  const at = now();
  const queue = await getTodayQueue(await getDb(), staff.officeId, at);
  const mine = queue.serving.find((r) => r.appointment.servedBy === staff.id);

  const errorCode = param(query.error);
  const referenceError =
    errorCode === "enter_reference"
      ? "Enter the appointment reference, for example APT-001234"
      : errorCode &&
          ["not_here", "not_waiting", "not_today"].includes(errorCode) &&
          isBookingErrorCode(errorCode)
        ? bookingMessage(errorCode, param(query.reference)?.slice(0, 20))
        : undefined;
  const otherError =
    !referenceError && isBookingErrorCode(errorCode)
      ? bookingMessage(errorCode, param(query.reference)?.slice(0, 20))
      : errorCode === "managers_only"
        ? "Only office managers can change times and places."
        : undefined;
  const done = resultMessage(query);

  return (
    <>
      <StaffBar staff={staff} current="queue" />
      <ErrorSummary
        errors={referenceError ? [{ href: "#reference", message: referenceError }] : []}
      />
      {done && <StatusMessage>{done}</StatusMessage>}
      {otherError && <StatusMessage kind="error">{otherError}</StatusMessage>}

      <p className="text-xl text-muted">{staff.officeName}</p>
      <h1 className="mb-2 text-3xl font-bold sm:text-4xl">Today&apos;s queue</h1>
      <p className="mb-8 text-muted">{formatDate(at)}</p>

      <div className="mb-10 grid gap-6 md:grid-cols-2">
        <section aria-labelledby="counter-heading" className="border-2 border-brand p-5">
          <h2 id="counter-heading" className="mb-3 text-2xl font-bold">
            Your counter
          </h2>
          {mine ? (
            <>
              <p className="mb-1 text-xl">
                Ticket <strong className="text-4xl">{ticket(mine.appointment.queueNumber)}</strong>
              </p>
              <p className="mb-4">
                {mine.appointment.citizenName}: {mine.serviceName} ({mine.appointment.reference})
              </p>
              <form action={completeAction}>
                <input type="hidden" name="id" value={mine.appointment.id} />
                <button type="submit" className="btn btn-primary">
                  Complete ticket {ticket(mine.appointment.queueNumber)}
                </button>
              </form>
            </>
          ) : (
            <>
              <p className="mb-4">
                {queue.waiting.length} {queue.waiting.length === 1 ? "person" : "people"} waiting.
              </p>
              <form action={callNextAction}>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={queue.waiting.length === 0}
                >
                  Call next
                </button>
              </form>
            </>
          )}
        </section>

        <section aria-labelledby="check-in-heading" className="border-2 border-brand p-5">
          <h2 id="check-in-heading" className="mb-3 text-2xl font-bold">
            Check someone in
          </h2>
          <form action={checkInAction} noValidate className="space-y-4">
            <div className={`space-y-2 ${referenceError ? "border-l-4 border-danger pl-4" : ""}`}>
              <label htmlFor="reference" className="block font-bold">
                Appointment reference
              </label>
              <p id="reference-hint" className="text-base text-muted">
                For example, APT-001234
              </p>
              <ErrorMessage id="reference-error" error={referenceError} />
              <input
                id="reference"
                name="reference"
                autoComplete="off"
                spellCheck={false}
                aria-describedby={`reference-hint${referenceError ? " reference-error" : ""}`}
                aria-invalid={referenceError ? true : undefined}
                className="field w-full max-w-[16ch]"
              />
            </div>
            <button type="submit" className="btn btn-primary">
              Check in
            </button>
          </form>
        </section>
      </div>

      <h2 className="mb-3 text-2xl font-bold">Waiting ({queue.waiting.length})</h2>
      {queue.waiting.length === 0 ? (
        <p className="mb-10">Nobody is waiting.</p>
      ) : (
        <div className="mb-10 overflow-x-auto">
          <table className="table">
            <caption className="sr-only">People waiting, in ticket order</caption>
            <thead>
              <tr>
                <th scope="col">Ticket</th>
                <th scope="col">Name</th>
                <th scope="col">Service</th>
                <th scope="col">Booked for</th>
                <th scope="col">Arrived</th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {queue.waiting.map(({ appointment: a, serviceName }) => (
                <tr key={a.id}>
                  <td className="font-bold">{ticket(a.queueNumber)}</td>
                  <td>{a.citizenName}</td>
                  <td>{serviceName}</td>
                  <td>{formatTime(a.startsAt)}</td>
                  <td>{a.checkedInAt && formatTime(a.checkedInAt)}</td>
                  <td>
                    <form action={missedAction}>
                      <input type="hidden" name="id" value={a.id} />
                      <Small danger>
                        Mark missed
                        <span className="sr-only"> for ticket {ticket(a.queueNumber)}</span>
                      </Small>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {queue.serving.length > 0 && (
        <>
          <h2 className="mb-3 text-2xl font-bold">At a counter ({queue.serving.length})</h2>
          <ul className="mb-10 list-disc space-y-1 pl-6">
            {queue.serving.map(({ appointment: a, servedByName }) => (
              <li key={a.id}>
                Ticket {ticket(a.queueNumber)}, {a.citizenName}, with {servedByName} since{" "}
                {a.calledAt && formatTime(a.calledAt)}
              </li>
            ))}
          </ul>
        </>
      )}

      <h2 className="mb-3 text-2xl font-bold">Not arrived yet ({queue.expected.length})</h2>
      {queue.expected.length === 0 ? (
        <p className="mb-10">Everyone booked for today has arrived.</p>
      ) : (
        <div className="mb-10 overflow-x-auto">
          <table className="table">
            <caption className="sr-only">
              Appointments today where the person has not checked in
            </caption>
            <thead>
              <tr>
                <th scope="col">Time</th>
                <th scope="col">Reference</th>
                <th scope="col">Name</th>
                <th scope="col">Service</th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {queue.expected.map(({ appointment: a, serviceName }) => (
                <tr key={a.id}>
                  <td>{formatTime(a.startsAt)}</td>
                  <td>{a.reference}</td>
                  <td>{a.citizenName}</td>
                  <td>{serviceName}</td>
                  <td>
                    <div className="flex flex-wrap gap-x-4 gap-y-1">
                      <form action={checkInAction}>
                        <input type="hidden" name="reference" value={a.reference} />
                        <Small>
                          Check in<span className="sr-only"> {a.citizenName}</span>
                        </Small>
                      </form>
                      {a.startsAt <= at && (
                        <form action={missedAction}>
                          <input type="hidden" name="id" value={a.id} />
                          <Small danger>
                            Mark missed<span className="sr-only"> for {a.citizenName}</span>
                          </Small>
                        </form>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {queue.finished.length > 0 && (
        <>
          <h2 className="mb-3 text-2xl font-bold">Finished today ({queue.finished.length})</h2>
          <ul className="mb-10 list-disc space-y-1 pl-6">
            {queue.finished.map(({ appointment: a }) => (
              <li key={a.id}>
                {a.queueNumber ? `Ticket ${ticket(a.queueNumber)}` : a.reference}, {a.citizenName}:{" "}
                {a.status === "completed" ? "completed" : "missed"}
              </li>
            ))}
          </ul>
        </>
      )}

      {isDemoMode && (
        <form action={demoVisitorsAction} className="mt-12 border-t border-border pt-6">
          <p className="mb-3 text-muted">
            Demo only: add fictional visitors to today&apos;s queue.
          </p>
          <button type="submit" className="btn btn-secondary">
            Add demo visitors
          </button>
        </form>
      )}

      <p className="mt-8 text-base">
        Times are shown in Sri Lanka time.{" "}
        <Link href="/" className="link">
          Public site
        </Link>
      </p>
    </>
  );
}
