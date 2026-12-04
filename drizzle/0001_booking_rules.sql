-- The booking rules, enforced by PostgreSQL itself. Whatever the app does, and however many
-- requests race each other, the data cannot break these rules.
--
--   * slots.booked_count is kept right by a trigger, and a CHECK keeps it within capacity:
--     no slot can ever be overbooked.
--   * One open appointment per person (email) per service: a partial unique index.
--   * No two open appointments for one person at overlapping times: an exclusion constraint.
--   * Appointments copy their office, service and times from the slot, so they never disagree.
--   * Only real status changes are allowed (booked -> checked in -> serving -> completed).
--   * Every change is written to appointment_events, with the staff member who made it.
--   * An officer serves one citizen at a time.

-- btree_gist lets one exclusion constraint mix "=" on ids with "&&" (overlaps) on time ranges.
CREATE EXTENSION IF NOT EXISTS btree_gist;
--> statement-breakpoint
ALTER SEQUENCE appointment_reference_seq OWNED BY appointments.reference;
--> statement-breakpoint
ALTER TABLE services ADD CONSTRAINT services_duration_check CHECK (duration_minutes BETWEEN 5 AND 240);
--> statement-breakpoint
ALTER TABLE office_services ADD CONSTRAINT office_services_counters_check CHECK (counters BETWEEN 1 AND 20);
--> statement-breakpoint
ALTER TABLE slots
  ADD CONSTRAINT slots_time_check CHECK (ends_at > starts_at),
  ADD CONSTRAINT slots_capacity_check CHECK (capacity BETWEEN 0 AND 50),
  -- The heart of "no overbooking". Capacity also cannot drop below the bookings already made.
  ADD CONSTRAINT slots_booked_within_capacity CHECK (booked_count BETWEEN 0 AND capacity),
  -- A slot must be for a service its office offers.
  ADD CONSTRAINT slots_office_service_fk FOREIGN KEY (office_id, service_id)
    REFERENCES office_services (office_id, service_id) ON DELETE CASCADE,
  -- Slots for one service at one office never overlap.
  ADD CONSTRAINT slots_no_overlap EXCLUDE USING gist (
    office_id WITH =, service_id WITH =, tstzrange(starts_at, ends_at) WITH &&
  );
--> statement-breakpoint
ALTER TABLE appointments
  ADD CONSTRAINT appointments_email_check CHECK (
    citizen_email = lower(citizen_email) AND citizen_email LIKE '_%@_%'
  ),
  ADD CONSTRAINT appointments_name_check CHECK (length(trim(citizen_name)) BETWEEN 1 AND 100),
  -- A ticket number exactly when the citizen has arrived.
  ADD CONSTRAINT appointments_queue_check CHECK (
    (status IN ('checked_in', 'serving', 'completed'))
      = (queue_number IS NOT NULL AND queue_date IS NOT NULL AND checked_in_at IS NOT NULL)
  ),
  ADD CONSTRAINT appointments_serving_check CHECK (
    (status = 'serving') <= (served_by IS NOT NULL AND called_at IS NOT NULL)
  ),
  ADD CONSTRAINT appointments_cancelled_check CHECK ((status = 'cancelled') = (cancelled_at IS NOT NULL)),
  -- One person cannot hold two open appointments at overlapping times, at any office.
  ADD CONSTRAINT appointments_no_overlap EXCLUDE USING gist (
    citizen_email WITH =, tstzrange(starts_at, ends_at) WITH &&
  ) WHERE (status IN ('booked', 'checked_in', 'serving'));
--> statement-breakpoint
CREATE UNIQUE INDEX appointments_one_open_per_service
  ON appointments (citizen_email, service_id)
  WHERE status IN ('booked', 'checked_in', 'serving');
--> statement-breakpoint
CREATE UNIQUE INDEX appointments_one_serving_per_officer
  ON appointments (served_by)
  WHERE status = 'serving';
--> statement-breakpoint
-- 1. Copy details from the slot, refuse closed slots, and allow only real status changes.
CREATE OR REPLACE FUNCTION appointments_before_write() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  s slots%ROWTYPE;
BEGIN
  IF TG_OP = 'INSERT' OR NEW.slot_id IS DISTINCT FROM OLD.slot_id THEN
    SELECT * INTO s FROM slots WHERE id = NEW.slot_id;
    IF s.is_closed THEN
      RAISE EXCEPTION 'slot_closed: slot % is not taking bookings', NEW.slot_id
        USING ERRCODE = 'check_violation';
    END IF;
    IF TG_OP = 'UPDATE' THEN
      IF OLD.status <> 'booked' THEN
        RAISE EXCEPTION 'reschedule_not_allowed: only a booked appointment can move'
          USING ERRCODE = 'check_violation';
      END IF;
      IF s.service_id <> OLD.service_id THEN
        RAISE EXCEPTION 'reschedule_not_allowed: the service cannot change'
          USING ERRCODE = 'check_violation';
      END IF;
    END IF;
    NEW.office_id := s.office_id;
    NEW.service_id := s.service_id;
    NEW.starts_at := s.starts_at;
    NEW.ends_at := s.ends_at;
  END IF;

  IF TG_OP = 'INSERT' AND NEW.status <> 'booked' THEN
    RAISE EXCEPTION 'invalid_status: new appointments start as booked'
      USING ERRCODE = 'check_violation';
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.status <> OLD.status AND NOT (
    (OLD.status = 'booked' AND NEW.status IN ('checked_in', 'cancelled', 'no_show'))
    OR (OLD.status = 'checked_in' AND NEW.status IN ('serving', 'no_show'))
    OR (OLD.status = 'serving' AND NEW.status = 'completed')
  ) THEN
    RAISE EXCEPTION 'invalid_status: % cannot change to %', OLD.status, NEW.status
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER appointments_before_write
  BEFORE INSERT OR UPDATE ON appointments
  FOR EACH ROW EXECUTE FUNCTION appointments_before_write();
--> statement-breakpoint
-- 2. Keep slots.booked_count right. Every appointment that is not cancelled holds a place.
--    The UPDATE locks the slot row, so bookings racing for one slot queue up here, and the
--    CHECK on slots rejects the one that would overbook it.
CREATE OR REPLACE FUNCTION appointments_count_places() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  held_before boolean := TG_OP IN ('UPDATE', 'DELETE') AND OLD.status <> 'cancelled';
  held_after boolean := TG_OP IN ('INSERT', 'UPDATE') AND NEW.status <> 'cancelled';
BEGIN
  IF TG_OP = 'UPDATE' AND held_before AND held_after AND OLD.slot_id = NEW.slot_id THEN
    RETURN NULL;
  END IF;
  IF held_before THEN
    UPDATE slots SET booked_count = booked_count - 1 WHERE id = OLD.slot_id;
  END IF;
  IF held_after THEN
    UPDATE slots SET booked_count = booked_count + 1 WHERE id = NEW.slot_id;
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER appointments_count_places
  AFTER INSERT OR UPDATE OF slot_id, status OR DELETE ON appointments
  FOR EACH ROW EXECUTE FUNCTION appointments_count_places();
--> statement-breakpoint
-- 3. History. The app names the staff member acting with set_config('app.actor_id', id, true).
CREATE OR REPLACE FUNCTION appointments_log_event() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  actor uuid := nullif(current_setting('app.actor_id', true), '')::uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO appointment_events (appointment_id, actor_staff_id, event, details)
    VALUES (NEW.id, actor, 'booked', jsonb_build_object('starts_at', NEW.starts_at));
    RETURN NULL;
  END IF;
  IF NEW.slot_id <> OLD.slot_id THEN
    INSERT INTO appointment_events (appointment_id, actor_staff_id, event, details)
    VALUES (NEW.id, actor, 'rescheduled', jsonb_build_object('from', OLD.starts_at, 'to', NEW.starts_at));
  END IF;
  IF NEW.status <> OLD.status THEN
    INSERT INTO appointment_events (appointment_id, actor_staff_id, event, details)
    VALUES (NEW.id, actor, NEW.status::text,
      CASE WHEN NEW.queue_number IS NOT NULL AND OLD.queue_number IS NULL
        THEN jsonb_build_object('queue_number', NEW.queue_number) END);
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER appointments_log_event
  AFTER INSERT OR UPDATE OF slot_id, status ON appointments
  FOR EACH ROW EXECUTE FUNCTION appointments_log_event();
