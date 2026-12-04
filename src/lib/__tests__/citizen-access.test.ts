import { describe, expect, it } from "vitest";

import { decodeAccess, encodeAccess, grantAccess } from "../citizen-access";

describe("appointment access cookie", () => {
  const now = new Date("2026-12-07T00:00:00Z");

  it("round-trips the appointment ids", () => {
    const value = grantAccess(grantAccess(undefined, 4, now), 9, now);
    expect(decodeAccess(value, now)).toEqual([4, 9]);
  });

  it("rejects an edited cookie", () => {
    const [ids, expires, signature] = encodeAccess([4], now).split(".");
    expect(decodeAccess(`${ids}-5.${expires}.${signature}`, now)).toEqual([]);
    expect(decodeAccess("4.9999999999.forged", now)).toEqual([]);
    expect(decodeAccess("nonsense", now)).toEqual([]);
  });

  it("expires after 30 days and keeps the 10 most recent", () => {
    const value = encodeAccess([1], now);
    expect(decodeAccess(value, new Date("2027-01-07T00:00:00Z"))).toEqual([]);

    let many: string | undefined;
    for (let id = 1; id <= 12; id++) many = grantAccess(many, id, now);
    expect(decodeAccess(many, now)).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });
});
