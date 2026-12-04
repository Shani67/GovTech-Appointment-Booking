import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgSequence,
  pgTable,
  primaryKey,
  serial,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/*
 * Tables and simple constraints live here. The rules Drizzle cannot express (triggers,
 * exclusion constraints, partial unique indexes) are in drizzle/0001_booking_rules.sql.
 */

const tz = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const offices = pgTable("offices", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  address: text("address").notNull(),
  directions: text("directions").notNull().default(""),
});

export const services = pgTable("services", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  summary: text("summary").notNull(),
  /** What the citizen must bring, one item per line. */
  whatToBring: text("what_to_bring").notNull(),
  durationMinutes: smallint("duration_minutes").notNull(),
});

/** Which services each office offers, and how many counters serve each one at the same time. */
export const officeServices = pgTable(
  "office_services",
  {
    officeId: integer("office_id")
      .notNull()
      .references(() => offices.id, { onDelete: "cascade" }),
    serviceId: integer("service_id")
      .notNull()
      .references(() => services.id, { onDelete: "cascade" }),
    counters: smallint("counters").notNull(),
  },
  (t) => [primaryKey({ columns: [t.officeId, t.serviceId] })],
);

/** One bookable time for one service at one office. */
export const slots = pgTable(
  "slots",
  {
    id: serial("id").primaryKey(),
    officeId: integer("office_id").notNull(),
    serviceId: integer("service_id").notNull(),
    startsAt: tz("starts_at").notNull(),
    endsAt: tz("ends_at").notNull(),
    capacity: smallint("capacity").notNull(),
    /** Maintained by a trigger on appointments. Never written by the app. */
    bookedCount: smallint("booked_count").notNull().default(0),
    isClosed: boolean("is_closed").notNull().default(false),
    /** Optimistic locking for staff edits. */
    version: integer("version").notNull().default(1),
  },
  (t) => [index("slots_office_starts_idx").on(t.officeId, t.startsAt)],
);

export const staffRole = pgEnum("staff_role", ["officer", "manager"]);
export type StaffRole = (typeof staffRole.enumValues)[number];

export const staffUsers = pgTable(
  "staff_users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    name: text("name").notNull(),
    role: staffRole("role").notNull(),
    officeId: integer("office_id")
      .notNull()
      .references(() => offices.id),
    passwordHash: text("password_hash").notNull(),
  },
  (t) => [uniqueIndex("staff_users_email_idx").on(sql`lower(${t.email})`)],
);

export const staffSessions = pgTable("staff_sessions", {
  tokenHash: text("token_hash").primaryKey(),
  staffId: uuid("staff_id")
    .notNull()
    .references(() => staffUsers.id, { onDelete: "cascade" }),
  expiresAt: tz("expires_at").notNull(),
});

export const appointmentStatus = pgEnum("appointment_status", [
  "booked",
  "checked_in",
  "serving",
  "completed",
  "cancelled",
  "no_show",
]);
export type AppointmentStatus = (typeof appointmentStatus.enumValues)[number];
/** Statuses that still need something to happen. Matches the partial indexes in 0001. */
export const OPEN_STATUSES = ["booked", "checked_in", "serving"] as const;

export const appointmentReferenceSeq = pgSequence("appointment_reference_seq", { startWith: 1001 });

export const appointments = pgTable(
  "appointments",
  {
    id: serial("id").primaryKey(),
    /** Set by the database from a sequence, for example APT-001234. */
    reference: text("reference")
      .notNull()
      .unique()
      .default(sql`'APT-' || lpad(nextval('appointment_reference_seq')::text, 6, '0')`),
    citizenName: text("citizen_name").notNull(),
    /** Stored in lower case (CHECK), so the rules treat Nimal@x and nimal@x as one person. */
    citizenEmail: text("citizen_email").notNull(),
    slotId: integer("slot_id")
      .notNull()
      .references(() => slots.id, { onDelete: "restrict" }),
    // The next four are copied from the slot by a trigger.
    officeId: integer("office_id")
      .notNull()
      .references(() => offices.id),
    serviceId: integer("service_id")
      .notNull()
      .references(() => services.id),
    startsAt: tz("starts_at").notNull(),
    endsAt: tz("ends_at").notNull(),
    status: appointmentStatus("status").notNull().default("booked"),
    queueDate: date("queue_date", { mode: "string" }),
    queueNumber: smallint("queue_number"),
    checkedInAt: tz("checked_in_at"),
    calledAt: tz("called_at"),
    completedAt: tz("completed_at"),
    cancelledAt: tz("cancelled_at"),
    servedBy: uuid("served_by").references(() => staffUsers.id, { onDelete: "set null" }),
    createdAt: tz("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("appointments_email_idx").on(t.citizenEmail),
    index("appointments_office_starts_idx").on(t.officeId, t.startsAt),
    uniqueIndex("appointments_queue_number_idx").on(t.officeId, t.queueDate, t.queueNumber),
  ],
);

/** Ticket numbers start at 1 each day at each office. */
export const queueCounters = pgTable(
  "queue_counters",
  {
    officeId: integer("office_id")
      .notNull()
      .references(() => offices.id, { onDelete: "cascade" }),
    queueDate: date("queue_date", { mode: "string" }).notNull(),
    lastNumber: smallint("last_number").notNull(),
  },
  (t) => [primaryKey({ columns: [t.officeId, t.queueDate] })],
);

/** Written only by the appointments_log_event trigger. */
export const appointmentEvents = pgTable(
  "appointment_events",
  {
    id: serial("id").primaryKey(),
    appointmentId: integer("appointment_id")
      .notNull()
      .references(() => appointments.id, { onDelete: "cascade" }),
    actorStaffId: uuid("actor_staff_id").references(() => staffUsers.id, { onDelete: "set null" }),
    event: text("event").notNull(),
    details: jsonb("details").$type<Record<string, string | number>>(),
    createdAt: tz("created_at").notNull().defaultNow(),
  },
  (t) => [index("appointment_events_appointment_idx").on(t.appointmentId, t.id)],
);

export type Office = typeof offices.$inferSelect;
export type Service = typeof services.$inferSelect;
export type Slot = typeof slots.$inferSelect;
export type Appointment = typeof appointments.$inferSelect;
export type AppointmentEvent = typeof appointmentEvents.$inferSelect;
