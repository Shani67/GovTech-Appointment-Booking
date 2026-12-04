import { describe, expect, it } from "vitest";

import {
  addDays,
  atColombo,
  colomboDate,
  formatDate,
  formatDateTime,
  formatShortDate,
  formatTime,
  isoWeekday,
  isValidDate,
} from "../time";

describe("Colombo time", () => {
  it("turns Colombo wall-clock times into instants and back", () => {
    const nine = atColombo("2026-12-07", "09:00");
    expect(nine.toISOString()).toBe("2026-12-07T03:30:00.000Z");
    expect(colomboDate(nine)).toBe("2026-12-07");
    // 11pm UTC is already the next day in Colombo.
    expect(colomboDate(new Date("2026-12-07T23:00:00Z"))).toBe("2026-12-08");
  });

  it("formats dates and times for people", () => {
    const at = atColombo("2026-12-07", "13:30");
    expect(formatTime(at)).toBe("1:30pm");
    expect(formatDate(at)).toBe("Monday 7 December 2026");
    expect(formatShortDate("2026-12-07")).toBe("Mon 7 Dec");
    expect(formatDateTime(at)).toBe("Monday 7 December 2026 at 1:30pm");
  });

  it("does calendar arithmetic and validation", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(isoWeekday("2026-12-07")).toBe(1);
    expect(isoWeekday("2026-12-13")).toBe(7);
    expect(isValidDate("2026-02-29")).toBe(false);
    expect(isValidDate("2028-02-29")).toBe(true);
    expect(isValidDate("07/12/2026")).toBe(false);
  });
});
