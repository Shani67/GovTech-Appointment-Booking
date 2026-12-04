/**
 * Every office is in Sri Lanka, which is always UTC+05:30 (no daylight saving).
 * Dates as strings ("2026-12-07") mean a calendar day in Colombo.
 */
export const TIME_ZONE = "Asia/Colombo";
const OFFSET = "+05:30";

/** The Colombo calendar date of an instant, as YYYY-MM-DD. */
export function colomboDate(instant: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(instant);
}

/** The instant of a Colombo wall-clock time, for example ("2026-12-07", "09:00"). */
export function atColombo(date: string, time: string): Date {
  return new Date(`${date}T${time}:00${OFFSET}`);
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function addMinutes(instant: Date, minutes: number): Date {
  return new Date(instant.getTime() + minutes * 60_000);
}

/** 1 = Monday ... 7 = Sunday. */
export function isoWeekday(date: string): number {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

export function isValidDate(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
    new Date(`${value}T00:00:00Z`).toISOString().startsWith(value)
  );
}

const fmt = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, ...options });

const timeFormat = fmt({ hour: "numeric", minute: "2-digit", hour12: true });

/** "9:00am" */
export function formatTime(instant: Date): string {
  return timeFormat.format(instant).replace(" ", "").toLowerCase();
}

/** "Monday 7 December 2026" */
export function formatDate(instant: Date | string): string {
  const d = typeof instant === "string" ? atColombo(instant, "12:00") : instant;
  return fmt({ weekday: "long", day: "numeric", month: "long", year: "numeric" })
    .format(d)
    .replace(",", "");
}

/** "Mon 7 Dec" */
export function formatShortDate(date: string): string {
  return fmt({ weekday: "short", day: "numeric", month: "short" })
    .format(atColombo(date, "12:00"))
    .replace(",", "");
}

/** "Monday 7 December 2026 at 9:00am" */
export function formatDateTime(instant: Date): string {
  return `${formatDate(instant)} at ${formatTime(instant)}`;
}
