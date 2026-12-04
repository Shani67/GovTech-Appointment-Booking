import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/*
 * Citizens do not have accounts. After booking, or after giving their reference and email,
 * their browser gets a signed cookie listing the appointments it may open.
 * The signature stops anyone editing the cookie to open someone else's appointment.
 */

const MAX_IDS = 10;
export const ACCESS_TTL_DAYS = 30;

function secret(): string {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  // Without SESSION_SECRET, derive one from the database URL, which is already secret.
  return createHash("sha256")
    .update(`appointments:${process.env.DATABASE_URL ?? "local-demo"}`)
    .digest("hex");
}

const sign = (payload: string) =>
  createHmac("sha256", secret()).update(payload).digest("base64url");

export function encodeAccess(ids: number[], now = new Date()): string {
  const expires = Math.floor(now.getTime() / 1000) + ACCESS_TTL_DAYS * 24 * 60 * 60;
  const payload = `${ids.slice(-MAX_IDS).join("-")}.${expires}`;
  return `${payload}.${sign(payload)}`;
}

export function decodeAccess(value: string | undefined, now = new Date()): number[] {
  if (!value) return [];
  const [idList, expires, signature] = value.split(".");
  if (!idList || !expires || !signature) return [];
  const expected = Buffer.from(sign(`${idList}.${expires}`));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return [];
  if (Number(expires) * 1000 < now.getTime()) return [];
  return idList.split("-").map(Number).filter(Number.isSafeInteger);
}

export function grantAccess(current: string | undefined, id: number, now = new Date()): string {
  const ids = decodeAccess(current, now).filter((existing) => existing !== id);
  return encodeAccess([...ids, id], now);
}
