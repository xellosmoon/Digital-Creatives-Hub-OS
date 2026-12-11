-- =============================================================
-- Migration 080: One front door for seats, team sessions and gatherings
-- =============================================================
-- Guests now answer "what brings you in?" on one booking page:
--   • working (alone or with friends)  → a seat booking (hub_bookings), as before
--   • working as one team / org        → a TEAM SESSION   ┐ both go through the
--   • any gathering (meeting and up)   → OPEN or EXCLUSIVE ┘ event proposal pipeline
--                                         (hub_events → events), as before
-- Every approved one lands on the public calendar; DTI counts them all as
-- events. "Exclusive" = by invitation (never called private/closed).
--
-- This migration adds:
--   1. hub_spaces — the real bookable spots (Meeting Table, Creative Zone,
--      Event Area), editable by admins. The old `spaces` table is template
--      demo data ("Conference Room 1, Building B") and is left untouched.
--   2. access / gathering_type / needs_screen / gear_notes / space on
--      hub_events (the request) and access / gathering_type / venue on
--      events (what the calendar shows).
--   3. create_event_proposal() accepting the new fields.
--
-- Safe to run more than once. Existing events default to 'open'.
-- =============================================================

-- ── 1. Spaces ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS hub_spaces (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  area        text,                         -- where it is, in plain words
  parts       text[] NOT NULL DEFAULT '{}', -- quadrants it takes up; spaces sharing one clash
  screen      text,                         -- e.g. 'Huawei IdeaHub'
  capacity    int,                          -- guidance for staff only, never enforced
  color       text NOT NULL DEFAULT 'violet',
  sort_order  int  NOT NULL DEFAULT 0,
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE hub_spaces ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can see hub spaces" ON hub_spaces;
CREATE POLICY "Anyone can see hub spaces" ON hub_spaces
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "Admins manage hub spaces" ON hub_spaces;
CREATE POLICY "Admins manage hub spaces" ON hub_spaces
  FOR ALL USING (
    EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role::text = 'admin')
  ) WITH CHECK (
    EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role::text = 'admin')
  );

DROP TRIGGER IF EXISTS update_hub_spaces_updated_at ON hub_spaces;
CREATE TRIGGER update_hub_spaces_updated_at
  BEFORE UPDATE ON hub_spaces
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Starting set, from the floor plan. Only seeded into an empty table.
INSERT INTO hub_spaces (name, area, parts, screen, color, sort_order)
SELECT * FROM (VALUES
  ('Meeting Table', 'Q2 · the big table under the IdeaHub', ARRAY['q2'], 'Huawei IdeaHub', 'violet', 1),
  ('Creative Zone', 'Q4 · by the second IdeaHub',            ARRAY['q4'], 'Huawei IdeaHub', 'teal',   2),
  ('Event Area',    'Q2 + Q4 together',                      ARRAY['q2','q4'], 'Both IdeaHubs', 'amber', 3)
) AS v(name, area, parts, screen, color, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM hub_spaces);

-- ── 2. New fields on requests and events ─────────────────────────────
ALTER TABLE hub_events ADD COLUMN IF NOT EXISTS access text NOT NULL DEFAULT 'open';
ALTER TABLE hub_events ADD COLUMN IF NOT EXISTS gathering_type text;
ALTER TABLE hub_events ADD COLUMN IF NOT EXISTS needs_screen boolean NOT NULL DEFAULT false;
ALTER TABLE hub_events ADD COLUMN IF NOT EXISTS gear_notes text;
ALTER TABLE hub_events ADD COLUMN IF NOT EXISTS space_id uuid REFERENCES hub_spaces(id) ON DELETE SET NULL;

ALTER TABLE hub_events DROP CONSTRAINT IF EXISTS hub_events_access_check;
ALTER TABLE hub_events ADD CONSTRAINT hub_events_access_check
  CHECK (access IN ('open', 'exclusive', 'team'));

ALTER TABLE events ADD COLUMN IF NOT EXISTS access text NOT NULL DEFAULT 'open';
ALTER TABLE events ADD COLUMN IF NOT EXISTS gathering_type text;
ALTER TABLE events ADD COLUMN IF NOT EXISTS venue_id uuid REFERENCES hub_spaces(id) ON DELETE SET NULL;

ALTER TABLE events DROP CONSTRAINT IF EXISTS events_access_check;
ALTER TABLE events ADD CONSTRAINT events_access_check
  CHECK (access IN ('open', 'exclusive', 'team'));

CREATE INDEX IF NOT EXISTS events_venue_idx ON events (venue_id) WHERE venue_id IS NOT NULL;

-- ── 3. Guests submit through this (they have no auth.uid()) ──────────
CREATE OR REPLACE FUNCTION create_event_proposal(payload jsonb)
RETURNS hub_events
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  new_row hub_events;
  v_access text := COALESCE(NULLIF(payload->>'access', ''), 'open');
BEGIN
  IF v_access NOT IN ('open', 'exclusive', 'team') THEN
    v_access := 'open';
  END IF;

  INSERT INTO hub_events (
    organizer_name, organizer_email, organizer_phone, organization, role,
    title, description, expected_guests, event_dates, creative_domains,
    status, facebook_page,
    access, gathering_type, needs_screen, gear_notes
  ) VALUES (
    payload->>'organizer_name',
    payload->>'organizer_email',
    payload->>'organizer_phone',
    payload->>'organization',
    payload->>'role',
    payload->>'title',
    payload->>'description',
    (payload->>'expected_guests')::integer,
    COALESCE(payload->'event_dates', '[]'::jsonb),
    CASE WHEN payload->'creative_domains' IS NULL OR jsonb_typeof(payload->'creative_domains') <> 'array'
      THEN '{}'::text[]
      ELSE ARRAY(SELECT jsonb_array_elements_text(payload->'creative_domains'))
    END,
    'pending_review',
    NULLIF(payload->>'facebook_page', ''),
    v_access,
    NULLIF(payload->>'gathering_type', ''),
    COALESCE((payload->>'needs_screen')::boolean, false),
    NULLIF(payload->>'gear_notes', '')
  )
  RETURNING * INTO new_row;

  RETURN new_row;
END;
$$;

GRANT EXECUTE ON FUNCTION create_event_proposal(jsonb) TO anon, authenticated;

-- ── 4. "Joining someone today?" on the kiosk ────────────────────────
-- Friends of someone who booked seats tap "Juan D.'s group" at check-in,
-- which saves hub_attendance.booking_id. The kiosk is a public screen, so
-- this only returns first name + last initial, never phone or email.
CREATE OR REPLACE FUNCTION get_today_parties()
RETURNS TABLE (
  id uuid,
  host text,
  group_size int,
  start_time timestamptz,
  end_time timestamptz,
  checked_in int
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    b.id,
    initcap(split_part(trim(b.guest_name), ' ', 1))
      || CASE WHEN position(' ' IN trim(b.guest_name)) > 0
           THEN ' ' || upper(left(regexp_replace(trim(b.guest_name), '^.*\s', ''), 1)) || '.'
           ELSE '' END,
    COALESCE(b.group_size, b.seats_used, 1),
    b.start_time,
    b.end_time,
    (SELECT count(*)::int FROM hub_attendance a WHERE a.booking_id = b.id)
  FROM hub_bookings b
  WHERE b.booking_date = (now() AT TIME ZONE 'Asia/Manila')::date
    AND b.status IN ('approved', 'active')
    AND b.booking_type = 'group'
    AND COALESCE(b.booking_reference, '') NOT LIKE 'EVT-%'
    AND COALESCE(trim(b.guest_name), '') <> ''
  ORDER BY b.start_time;
$$;

GRANT EXECUTE ON FUNCTION get_today_parties() TO anon, authenticated;

-- The person who booked doesn't have to pick their own group: when a
-- check-in's mobile number matches today's approved booking, it's linked
-- automatically. Explicit picks (booking_id or event_id set) are left alone.
CREATE OR REPLACE FUNCTION link_attendance_to_booking()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_digits text := right(regexp_replace(COALESCE(NEW.mobile_number, ''), '\D', '', 'g'), 10);
BEGIN
  IF NEW.booking_id IS NULL AND NEW.event_id IS NULL AND length(v_digits) = 10 THEN
    SELECT b.id INTO NEW.booking_id
    FROM hub_bookings b
    WHERE b.booking_date = (COALESCE(NEW.check_in_time, now()) AT TIME ZONE 'Asia/Manila')::date
      AND b.status IN ('approved', 'active')
      AND COALESCE(b.booking_reference, '') NOT LIKE 'EVT-%'
      AND right(regexp_replace(COALESCE(b.guest_phone, ''), '\D', '', 'g'), 10) = v_digits
    ORDER BY b.start_time
    LIMIT 1;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_link_attendance_to_booking ON hub_attendance;
CREATE TRIGGER trg_link_attendance_to_booking
  BEFORE INSERT ON hub_attendance
  FOR EACH ROW EXECUTE FUNCTION link_attendance_to_booking();
