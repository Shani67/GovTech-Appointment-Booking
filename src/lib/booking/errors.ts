/** Every way a booking rule can say no, with the message shown to the person. */
export const BOOKING_ERRORS = {
  full: "That time has just been fully booked. Choose another time.",
  unavailable: "That time is not available. Choose another time.",
  closed: "That time is no longer taking bookings. Choose another time.",
  duplicate:
    "This email address already has an appointment for this service. Change or cancel that appointment instead.",
  overlap: "You already have another appointment at that time.",
  same_time: "Your appointment is already at that time. Choose a different time.",
  other_service: "Choose a time for the same service.",
  cannot_change: "This appointment can no longer be changed.",
  cannot_cancel: "This appointment can no longer be cancelled.",
  invalid_status: "This appointment has already been updated. Refresh the page to see it.",
  not_here: "No appointment {ref} was found at this office.",
  not_waiting: "{ref} is not waiting to check in.",
  not_today: "{ref} is for another day, not today.",
  serving: "You are already serving someone. Complete that first.",
  not_serving: "{ref} is not being served.",
  not_started: "{ref} has not started yet.",
  cannot_miss: "{ref} cannot be marked as missed.",
  stale:
    "Someone else changed this time while you were looking at it. Check the new numbers and try again.",
  below_booked:
    "People have already booked this time. The number of places cannot be lower than the number booked.",
} as const;

export type BookingErrorCode = keyof typeof BOOKING_ERRORS;

export const isBookingErrorCode = (value: unknown): value is BookingErrorCode =>
  typeof value === "string" && Object.hasOwn(BOOKING_ERRORS, value);

export function bookingMessage(code: BookingErrorCode, reference?: string): string {
  return BOOKING_ERRORS[code].replace("{ref}", reference ?? "This appointment");
}

/** A booking rule said no. `code` travels in redirects; `message` is for people. */
export class BookingError extends Error {
  constructor(
    public readonly code: BookingErrorCode,
    public readonly reference?: string,
  ) {
    super(bookingMessage(code, reference));
    this.name = "BookingError";
  }
}

export class NotFoundError extends Error {
  constructor(message = "Not found") {
    super(message);
    this.name = "NotFoundError";
  }
}

/** Constraint or trigger name in a database error => the matching booking error. */
const DATABASE_RULES: [string, BookingErrorCode][] = [
  ["slots_booked_within_capacity", "full"],
  ["appointments_one_open_per_service", "duplicate"],
  ["appointments_no_overlap", "overlap"],
  ["appointments_one_serving_per_officer", "serving"],
  ["slot_closed", "closed"],
  ["reschedule_not_allowed", "cannot_change"],
  ["invalid_status", "invalid_status"],
];

function describe(error: unknown): string {
  const parts: string[] = [];
  let current: unknown = error;
  for (let depth = 0; current && depth < 4; depth++) {
    if (current instanceof Error) parts.push(current.message);
    const c = current as { constraint_name?: string; constraint?: string; cause?: unknown };
    if (c.constraint_name) parts.push(c.constraint_name);
    if (c.constraint) parts.push(c.constraint);
    current = c.cause;
  }
  return parts.join(" | ");
}

/**
 * The app checks the rules first to give a clear answer. The database rules catch anything
 * that slips past, such as two requests racing. This turns those database errors into
 * BookingErrors, and rethrows anything else.
 */
export function translateDatabaseError(error: unknown): never {
  if (error instanceof BookingError || error instanceof NotFoundError) throw error;
  const text = describe(error);
  for (const [rule, code] of DATABASE_RULES) {
    if (text.includes(rule)) throw new BookingError(code);
  }
  throw error;
}
