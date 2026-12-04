/**
 * The current time. End-to-end tests can freeze it with FIXED_NOW (an ISO date-time),
 * so pages about "today" are predictable. Never set it in production.
 */
export function now(): Date {
  const fixed = process.env.FIXED_NOW;
  return fixed ? new Date(fixed) : new Date();
}
