import { bookingMessage, isBookingErrorCode } from "./errors";

const STEP_ERRORS: Record<string, { field: string; message: string }> = {
  choose_service: { field: "service", message: "Select the service you need" },
  choose_office: { field: "office", message: "Select an office" },
  choose_slot: { field: "slot", message: "Select a time" },
};

/** Turns an ?error= code from a redirect into a message, ignoring anything unknown. */
export function errorFromQuery(code: string | undefined, field = "slot") {
  if (!code) return undefined;
  if (STEP_ERRORS[code]) return STEP_ERRORS[code];
  if (isBookingErrorCode(code)) return { field, message: bookingMessage(code) };
  return undefined;
}

export const param = (value: string | string[] | undefined) =>
  typeof value === "string" ? value : undefined;
