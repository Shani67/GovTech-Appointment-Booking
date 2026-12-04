/** How many days ahead citizens can book, counting today. */
export const BOOKING_WINDOW_DAYS = 21;

/** When offices are open, by ISO weekday (1 = Monday). Slots are made inside these times. */
export const OPENING_HOURS: Record<number, [string, string][]> = {
  1: [
    ["09:00", "12:30"],
    ["13:30", "16:00"],
  ],
  2: [
    ["09:00", "12:30"],
    ["13:30", "16:00"],
  ],
  3: [
    ["09:00", "12:30"],
    ["13:30", "16:00"],
  ],
  4: [
    ["09:00", "12:30"],
    ["13:30", "16:00"],
  ],
  5: [
    ["09:00", "12:30"],
    ["13:30", "16:00"],
  ],
  6: [["09:00", "12:00"]],
};
