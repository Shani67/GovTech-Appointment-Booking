import Link from "next/link";

import type { Slot } from "@/db/schema";
import { isBookable, placesLeft, type CalendarDay } from "@/lib/booking/slots";
import { formatDate, formatShortDate, formatTime } from "@/lib/time";

import { ErrorMessage } from "./ui";

/**
 * The days in the booking window as links, and the times on the chosen day as radios.
 * Put it inside a form that posts or GETs "slot". Works without JavaScript.
 */
export function TimePicker({
  days,
  date,
  slots,
  dayHref,
  now,
  error,
  currentSlotId,
}: {
  days: CalendarDay[];
  date: string | undefined;
  slots: Slot[];
  dayHref: (date: string) => string;
  now: Date;
  error?: string;
  currentSlotId?: number;
}) {
  const visible = slots.filter((s) => s.startsAt > now);
  return (
    <>
      <nav aria-labelledby="days-heading" className="mb-8">
        <h2 id="days-heading" className="mb-3 text-2xl font-bold">
          Choose a day
        </h2>
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-2">
          {days.map((day) => {
            const current = day.date === date;
            return (
              <li key={day.date}>
                <Link
                  href={dayHref(day.date)}
                  aria-current={current ? "date" : undefined}
                  className={`block border-2 px-3 py-2 no-underline ${
                    current
                      ? "border-brand bg-brand text-white"
                      : "border-border text-ink hover:border-brand"
                  }`}
                >
                  <span className={`block font-bold ${current ? "" : "text-link underline"}`}>
                    {formatShortDate(day.date)}
                  </span>
                  <span className={`block text-base ${current ? "" : "text-muted"}`}>
                    {day.free === 0
                      ? "No times"
                      : `${day.free} ${day.free === 1 ? "time" : "times"} free`}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {!date ? (
        <p className="mb-8">There are no free times in the booking window. Try another office.</p>
      ) : (
        <div className={`mb-8 space-y-3 ${error ? "border-l-4 border-danger pl-4" : ""}`}>
          <fieldset aria-describedby={error ? "slot-error" : undefined}>
            <legend className="mb-3 text-2xl font-bold">Times on {formatDate(date)}</legend>
            <ErrorMessage id="slot-error" error={error} />
            {visible.length === 0 ? (
              <p>There are no times left on this day. Choose another day.</p>
            ) : (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3">
                {visible.map((slot, i) => {
                  const id = i === 0 ? "slot" : `slot-${slot.id}`;
                  const current = slot.id === currentSlotId;
                  const open = isBookable(slot, now) && !current;
                  const left = placesLeft(slot);
                  const status = current
                    ? "Your current time"
                    : slot.isClosed
                      ? "Not available"
                      : left === 0
                        ? "Fully booked"
                        : `${left} ${left === 1 ? "place" : "places"} left`;
                  return (
                    <div
                      key={slot.id}
                      className={`grid grid-cols-[2.5rem_1fr] items-center gap-x-2 border border-border p-2 ${open ? "" : "bg-surface"}`}
                    >
                      <input
                        type="radio"
                        name="slot"
                        id={id}
                        value={slot.id}
                        disabled={!open}
                        aria-describedby={`${id}-hint`}
                        className="radio"
                      />
                      <label
                        htmlFor={id}
                        className={`font-bold ${open ? "cursor-pointer" : "text-muted line-through"}`}
                      >
                        {formatTime(slot.startsAt)}
                      </label>
                      <p id={`${id}-hint`} className="col-start-2 text-base text-muted">
                        {status}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </fieldset>
        </div>
      )}
    </>
  );
}
