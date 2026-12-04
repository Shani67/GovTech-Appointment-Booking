import { eq } from "drizzle-orm";
import type { Metadata } from "next";

import { StaffBar } from "@/components/staff-bar";
import { StatusMessage } from "@/components/ui";
import { getDb } from "@/db";
import { officeServices, services } from "@/db/schema";
import { bookingMessage, isBookingErrorCode } from "@/lib/booking/errors";
import { param } from "@/lib/booking/messages";
import { ensureSlots, placesLeft, slotsOnDay } from "@/lib/booking/slots";
import { now } from "@/lib/clock";
import { requireManager } from "@/lib/session";
import { colomboDate, formatDate, formatTime, isValidDate } from "@/lib/time";

import { updateSlotAction } from "../actions";

export const metadata: Metadata = { title: "Times and places" };
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function SlotsPage({ searchParams }: Props) {
  const manager = await requireManager();
  const query = await searchParams;
  const db = await getDb();
  const offered = await db
    .select({ service: services })
    .from(officeServices)
    .innerJoin(services, eq(services.id, officeServices.serviceId))
    .where(eq(officeServices.officeId, manager.officeId))
    .orderBy(services.name)
    .then((rows) => rows.map((r) => r.service));
  const service = offered.find((s) => s.slug === param(query.service)) ?? offered[0];
  const requested = param(query.date);
  const date = isValidDate(requested) ? requested : colomboDate(now());

  await ensureSlots(db, manager.officeId, service.id, colomboDate(now()));
  const daySlots = await slotsOnDay(db, manager.officeId, service.id, date);

  const changed = Number(param(query.saved) ?? param(query.slot));
  const changedSlot = daySlots.find((s) => s.id === changed);
  const errorCode = param(query.error);
  const error =
    errorCode === "capacity"
      ? "Enter a whole number of places from 0 to 50."
      : isBookingErrorCode(errorCode)
        ? bookingMessage(errorCode)
        : undefined;

  return (
    <>
      <StaffBar staff={manager} current="slots" />
      {param(query.saved) && changedSlot && (
        <StatusMessage>
          {formatTime(changedSlot.startsAt)} now has {changedSlot.capacity}{" "}
          {changedSlot.capacity === 1 ? "place" : "places"}
          {changedSlot.isClosed ? " and is closed to new bookings." : "."}
        </StatusMessage>
      )}
      {error && (
        <StatusMessage kind="error">
          {changedSlot && `${formatTime(changedSlot.startsAt)}: `}
          {error}
        </StatusMessage>
      )}

      <p className="text-xl text-muted">{manager.officeName}</p>
      <h1 className="mb-4 text-3xl font-bold sm:text-4xl">Times and places</h1>
      <p className="mb-8 max-w-2xl">
        Change how many people can book each time, or stop new bookings. People already booked keep
        their appointments.
      </p>

      <form method="get" className="mb-8 flex flex-wrap items-end gap-4">
        <div className="space-y-2">
          <label htmlFor="service" className="block font-bold">
            Service
          </label>
          <select id="service" name="service" defaultValue={service.slug} className="field">
            {offered.map((s) => (
              <option key={s.slug} value={s.slug}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <label htmlFor="date" className="block font-bold">
            Date
          </label>
          <input id="date" name="date" type="date" defaultValue={date} className="field" />
        </div>
        <button type="submit" className="btn btn-secondary">
          Show times
        </button>
      </form>

      <h2 className="mb-4 text-2xl font-bold">
        {service.name}, {formatDate(date)}
      </h2>
      {daySlots.length === 0 ? (
        <p>The office is closed on this day, or it is outside the booking window.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="table">
            <caption className="sr-only">
              Times for {service.name} on {formatDate(date)}
            </caption>
            <thead>
              <tr>
                <th scope="col">Time</th>
                <th scope="col">Booked</th>
                <th scope="col">Places</th>
              </tr>
            </thead>
            <tbody>
              {daySlots.map((slot) => {
                const time = formatTime(slot.startsAt);
                return (
                  <tr key={slot.id}>
                    <th scope="row" className="whitespace-nowrap">
                      {time}
                    </th>
                    <td>
                      {slot.bookedCount} of {slot.capacity}{" "}
                      {slot.isClosed ? (
                        <strong className="tag bg-slate-200 text-slate-900">Closed</strong>
                      ) : placesLeft(slot) === 0 ? (
                        <strong className="tag bg-red-100 text-red-950">Full</strong>
                      ) : null}
                    </td>
                    <td>
                      <form
                        action={updateSlotAction}
                        className="flex flex-wrap items-center gap-x-4 gap-y-2"
                      >
                        <input type="hidden" name="id" value={slot.id} />
                        <input type="hidden" name="version" value={slot.version} />
                        <input type="hidden" name="service" value={service.slug} />
                        <input type="hidden" name="date" value={date} />
                        <label htmlFor={`capacity-${slot.id}`} className="font-bold">
                          Places<span className="sr-only"> at {time}</span>
                        </label>
                        <input
                          id={`capacity-${slot.id}`}
                          name="capacity"
                          type="number"
                          min={0}
                          max={50}
                          inputMode="numeric"
                          defaultValue={slot.capacity}
                          className="field w-[7ch]"
                        />
                        <span className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            id={`closed-${slot.id}`}
                            name="closed"
                            value="1"
                            defaultChecked={slot.isClosed}
                            className="size-6 accent-ink"
                          />
                          <label htmlFor={`closed-${slot.id}`}>
                            Stop new bookings<span className="sr-only"> at {time}</span>
                          </label>
                        </span>
                        <button type="submit" className="btn btn-secondary btn-small">
                          Save<span className="sr-only"> {time}</span>
                        </button>
                      </form>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
