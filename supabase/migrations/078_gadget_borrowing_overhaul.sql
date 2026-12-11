-- =============================================================
-- Migration 078: Gadget borrowing overhaul
-- =============================================================
-- 1. Units are free or taken BY TIME, not by a sticky label.
--    Approving any loan flipped the unit to items.status = 'borrowed'
--    until it was checked back in, and get_available_items refused every
--    unit that wasn't 'available' — so one approved loan (even next
--    week's) locked that unit out for every other time slot, and the
--    public card said "All Units In Use". items.status now only records
--    the unit's physical state (available / maintenance / broken /
--    retired); "out right now" is worked out from the loans themselves.
--
-- 2. Gear taken OUTSIDE the Hub that's past its end time and not checked
--    back in ("late") keeps its unit blocked until staff check it in — it
--    really is still out there, so nobody else can be promised it.
--    Gear used INSIDE the Hub (e.g. the PCs) frees up at its end time even
--    if nobody pressed Return — it never left the building, so a missed
--    check-in shouldn't make a free unit look taken. The admin Desk still
--    lists it as "not checked in" so staff can tidy up.
--
-- 3. get_gadget_availability(): per gadget, how many units are free right
--    now and when the next one frees up — counts only, for the public
--    Gadgets page.
--
-- 4. Gadgets requested with a room booking follow the booking: approving
--    the booking approves them (no second approval on the Gadgets page),
--    rejecting/cancelling it cancels them (as since 067, now with a
--    reason). They also get the borrower's name/contact from the booking
--    — all 29 so far had none, so the receiving form was blank.
--
-- 5. Why a loan was cancelled, and by whom (status_reason / status_note /
--    status_changed_by), same as room bookings since 067.
--
-- 6. Guests (no account) can look up their gadget requests by reference
--    or mobile number, and cancel one that hasn't started yet.
--
-- Every function here that a guest can reach is SECURITY DEFINER with a
-- fixed search_path (guests can't read borrowings/hub_bookings directly)
-- and restates its GRANT — see MIGRATION_CHECKLIST.md.
-- =============================================================

-- ── 1. Decision reasons ─────────────────────────────────────────────
ALTER TABLE borrowings
  ADD COLUMN IF NOT EXISTS status_reason TEXT,
  ADD COLUMN IF NOT EXISTS status_note TEXT,
  ADD COLUMN IF NOT EXISTS status_changed_by TEXT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'borrowings_status_changed_by_check') THEN
    ALTER TABLE borrowings ADD CONSTRAINT borrowings_status_changed_by_check
      CHECK (status_changed_by IN ('guest', 'admin', 'system'));
  END IF;
END $$;

-- ── 2. Units: physical state only ───────────────────────────────────
DROP TRIGGER IF EXISTS borrowing_status_sync ON borrowings;
DROP FUNCTION IF EXISTS sync_item_status_on_borrowing();

UPDATE items SET status = 'available' WHERE status = 'borrowed';

-- ── 3. Which units are free for a time window ───────────────────────
-- SECURITY DEFINER: must see every borrower's loans to find conflicts
-- (guests can't read borrowings). Returns unit ids only, no borrower data.
CREATE OR REPLACE FUNCTION get_available_items(
  p_asset_id UUID,
  p_start TIMESTAMPTZ,
  p_end TIMESTAMPTZ
)
RETURNS TABLE(item_id UUID)
LANGUAGE sql STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT i.id
  FROM items i
  WHERE i.asset_id = p_asset_id
    AND i.status NOT IN ('maintenance', 'broken', 'retired')
    AND NOT EXISTS (
      SELECT 1 FROM borrowings b
      WHERE b.item_id = i.id
        AND b.status IN ('pending', 'approved', 'active', 'overdue')
        AND tstzrange(
              b.start_time,
              -- Taken outside and late (past its end, not checked in): still
              -- out there, so it blocks the unit until staff check it in.
              CASE WHEN b.status IN ('approved', 'active', 'overdue') AND b.end_time <= now()
                        AND b.usage_type = 'outside'
                   THEN 'infinity'::timestamptz ELSE b.end_time END,
              '[)'
            ) && tstzrange(p_start, p_end, '[)')
    )
  ORDER BY i.asset_tag NULLS LAST, i.id;
$$;

GRANT EXECUTE ON FUNCTION get_available_items(UUID, TIMESTAMPTZ, TIMESTAMPTZ) TO anon, authenticated;

-- ── 4. Right-now availability per gadget (public page) ──────────────
-- Counts and a time only — never who has a unit.
CREATE OR REPLACE FUNCTION get_gadget_availability()
RETURNS TABLE (
  asset_id UUID,
  usable_units INT,      -- units not in maintenance / broken / retired
  free_now INT,          -- of those, not out or held right now
  late_units INT,        -- taken outside, past their end time, not checked in
  next_free_at TIMESTAMPTZ -- earliest scheduled end among busy units
)
LANGUAGE sql STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH units AS (
    SELECT i.id, i.asset_id
    FROM items i
    WHERE i.status NOT IN ('maintenance', 'broken', 'retired')
  ),
  busy AS (
    SELECT u.id,
      max(CASE WHEN b.status IN ('approved', 'active', 'overdue') AND b.end_time <= now()
                    AND b.usage_type = 'outside'
               THEN 'infinity'::timestamptz ELSE b.end_time END) AS until
    FROM units u
    JOIN borrowings b ON b.item_id = u.id
    WHERE b.status IN ('pending', 'approved', 'active', 'overdue')
      AND b.start_time <= now()
      AND (b.end_time > now()
           OR (b.status IN ('approved', 'active', 'overdue') AND b.usage_type = 'outside'))
    GROUP BY u.id
  )
  SELECT
    a.id,
    count(u.id)::int,
    (count(u.id) - count(bz.id))::int,
    (count(bz.id) FILTER (WHERE bz.until = 'infinity'::timestamptz))::int,
    min(bz.until) FILTER (WHERE bz.until <> 'infinity'::timestamptz)
  FROM assets a
  LEFT JOIN units u ON u.asset_id = a.id
  LEFT JOIN busy bz ON bz.id = u.id
  WHERE a.is_active
  GROUP BY a.id;
$$;

GRANT EXECUTE ON FUNCTION get_gadget_availability() TO anon, authenticated;

-- ── 5. Gadgets follow their room booking ────────────────────────────
-- SECURITY DEFINER: a guest cancelling their own booking (cancel_hub_booking)
-- has no write access to borrowings, and an admin's booking update
-- shouldn't depend on which borrowings policies apply. (Restated from 067.)
CREATE OR REPLACE FUNCTION cancel_borrowings_on_booking_close()
RETURNS TRIGGER
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF OLD.status IS DISTINCT FROM NEW.status THEN
    IF NEW.status IN ('cancelled', 'rejected') THEN
      UPDATE borrowings
      SET status = 'cancelled',
          status_reason = CASE WHEN NEW.status = 'rejected'
                               THEN 'The room booking was not approved'
                               ELSE 'The room booking was cancelled' END,
          status_changed_by = 'system'
      WHERE booking_id = NEW.id AND status IN ('pending', 'approved');
    ELSIF NEW.status = 'approved' THEN
      UPDATE borrowings
      SET status = 'approved',
          approved_by = COALESCE(auth.uid(), approved_by)
      WHERE booking_id = NEW.id AND status = 'pending';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
-- (trg_cancel_borrowings_on_booking_close from 067 already calls this
-- AFTER UPDATE OF status ON hub_bookings.)

-- Borrower details come from the booking when the request didn't carry
-- them. SECURITY DEFINER: a guest inserting can't read hub_bookings.
CREATE OR REPLACE FUNCTION fill_borrower_from_booking()
RETURNS TRIGGER
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  hb RECORD;
BEGIN
  IF NEW.booking_id IS NOT NULL THEN
    SELECT guest_name, guest_phone, guest_email, organization, booking_reference
      INTO hb
      FROM hub_bookings WHERE id = NEW.booking_id;
    IF FOUND THEN
      NEW.borrower_name := COALESCE(NULLIF(trim(NEW.borrower_name), ''), hb.guest_name);
      NEW.borrower_contact := COALESCE(NULLIF(trim(NEW.borrower_contact), ''), NULLIF(trim(hb.guest_phone), ''), hb.guest_email);
      NEW.borrower_office := COALESCE(NULLIF(trim(NEW.borrower_office), ''), NULLIF(trim(hb.organization), ''));
      NEW.device_operator_name := COALESCE(NULLIF(trim(NEW.device_operator_name), ''), NEW.borrower_name);
      NEW.destination_location := COALESCE(NULLIF(trim(NEW.destination_location), ''), 'Digital Creatives Hub');
      NEW.purpose := COALESCE(NULLIF(trim(NEW.purpose), ''), 'For room booking ' || hb.booking_reference);
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_fill_borrower_from_booking ON borrowings;
CREATE TRIGGER trg_fill_borrower_from_booking
  BEFORE INSERT ON borrowings
  FOR EACH ROW EXECUTE FUNCTION fill_borrower_from_booking();

-- Backfill the booking-linked requests saved without a borrower.
UPDATE borrowings b
SET borrower_name = COALESCE(NULLIF(trim(b.borrower_name), ''), hb.guest_name),
    borrower_contact = COALESCE(NULLIF(trim(b.borrower_contact), ''), NULLIF(trim(hb.guest_phone), ''), hb.guest_email),
    borrower_office = COALESCE(NULLIF(trim(b.borrower_office), ''), NULLIF(trim(hb.organization), '')),
    device_operator_name = COALESCE(NULLIF(trim(b.device_operator_name), ''), hb.guest_name),
    destination_location = COALESCE(NULLIF(trim(b.destination_location), ''), 'Digital Creatives Hub')
FROM hub_bookings hb
WHERE b.booking_id = hb.id
  AND (b.borrower_name IS NULL OR trim(b.borrower_name) = '');

-- ── 6. create_borrowing: also links a room booking ──────────────────
-- Restated from 069 with booking_id added. SECURITY DEFINER: a guest has
-- no read access to borrowings, so a plain insert-and-return fails.
-- user_id is always the caller's own (NULL for a guest); status is always
-- 'pending'; the exclusion constraint still refuses a double-booked unit.
CREATE OR REPLACE FUNCTION create_borrowing(payload jsonb)
RETURNS text
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  ref text;
BEGIN
  INSERT INTO borrowings (
    user_id, item_id, asset_id, booking_id, usage_type, destination_location,
    start_time, end_time, duration_hours, matched_tier_hours, total_price,
    status, purpose, borrower_name, borrower_office, borrower_contact,
    device_operator_name, late_fee_rate, late_fee_unit
  ) VALUES (
    auth.uid(),
    (payload->>'item_id')::uuid,
    (payload->>'asset_id')::uuid,
    NULLIF(payload->>'booking_id', '')::uuid,
    payload->>'usage_type',
    payload->>'destination_location',
    (payload->>'start_time')::timestamptz,
    (payload->>'end_time')::timestamptz,
    (payload->>'duration_hours')::numeric,
    COALESCE((payload->>'matched_tier_hours')::numeric, 0),
    COALESCE((payload->>'total_price')::numeric, 0),
    'pending',
    payload->>'purpose',
    payload->>'borrower_name',
    payload->>'borrower_office',
    payload->>'borrower_contact',
    payload->>'device_operator_name',
    (payload->>'late_fee_rate')::numeric,
    payload->>'late_fee_unit'
  )
  RETURNING borrowing_reference INTO ref;

  RETURN ref;
END;
$$ LANGUAGE plpgsql;

GRANT EXECUTE ON FUNCTION create_borrowing(jsonb) TO anon, authenticated;

-- ── 7. Guest lookup + cancel ────────────────────────────────────────
-- Same "prove you know it" model as lookup_hub_booking: the reference
-- (with or without its BRW- prefix), or the full mobile number it was
-- made with (10+ digits — no partial-number fishing).
DROP FUNCTION IF EXISTS lookup_borrowing(text, text);
CREATE FUNCTION lookup_borrowing(p_reference text, p_mobile text)
RETURNS TABLE (
  borrowing_reference text,
  status text,
  asset_name text,
  unit_tag text,
  serial_number text,
  included_items text[],
  start_time timestamptz,
  end_time timestamptz,
  usage_type text,
  destination_location text,
  purpose text,
  borrower_name text,
  borrower_office text,
  borrower_contact text,
  device_operator_name text,
  late_fee_rate numeric,
  late_fee_unit text,
  status_reason text,
  status_note text,
  status_changed_by text,
  booking_reference text,
  actual_return_time timestamptz,
  created_at timestamptz
)
LANGUAGE sql STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    b.borrowing_reference, b.status, a.name, i.asset_tag, i.serial_number,
    COALESCE(a.included_items, ARRAY[]::text[]),
    b.start_time, b.end_time, b.usage_type, b.destination_location, b.purpose,
    b.borrower_name, b.borrower_office, b.borrower_contact, b.device_operator_name,
    b.late_fee_rate, b.late_fee_unit,
    b.status_reason, b.status_note, b.status_changed_by,
    hb.booking_reference, b.actual_return_time, b.created_at
  FROM borrowings b
  LEFT JOIN assets a ON a.id = b.asset_id
  LEFT JOIN items i ON i.id = b.item_id
  LEFT JOIN hub_bookings hb ON hb.id = b.booking_id
  WHERE
    (
      NULLIF(trim(p_reference), '') IS NOT NULL
      AND b.borrowing_reference IN (upper(trim(p_reference)), 'BRW-' || upper(trim(p_reference)))
    )
    OR (
      NULLIF(trim(p_reference), '') IS NULL
      AND length(regexp_replace(COALESCE(p_mobile, ''), '\D', '', 'g')) >= 10
      AND regexp_replace(COALESCE(b.borrower_contact, ''), '\D', '', 'g')
          = regexp_replace(p_mobile, '\D', '', 'g')
    )
  ORDER BY b.created_at DESC
  LIMIT 50;
$$;

GRANT EXECUTE ON FUNCTION lookup_borrowing(text, text) TO anon, authenticated;

-- A guest can cancel their own request until it starts. The mobile number
-- must match the one on the request.
CREATE OR REPLACE FUNCTION cancel_borrowing(p_reference text, p_mobile text, p_reason text DEFAULT NULL, p_note text DEFAULT NULL)
RETURNS boolean
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  affected integer;
BEGIN
  IF length(regexp_replace(COALESCE(p_mobile, ''), '\D', '', 'g')) < 10 THEN
    RETURN false;
  END IF;
  UPDATE borrowings
  SET status = 'cancelled',
      status_reason = NULLIF(trim(p_reason), ''),
      status_note = NULLIF(trim(p_note), ''),
      status_changed_by = 'guest'
  WHERE borrowing_reference IN (upper(trim(p_reference)), 'BRW-' || upper(trim(p_reference)))
    AND regexp_replace(COALESCE(borrower_contact, ''), '\D', '', 'g') = regexp_replace(p_mobile, '\D', '', 'g')
    AND (status = 'pending' OR (status = 'approved' AND start_time > now()));
  GET DIAGNOSTICS affected = ROW_COUNT;
  RETURN affected > 0;
END;
$$ LANGUAGE plpgsql;

GRANT EXECUTE ON FUNCTION cancel_borrowing(text, text, text, text) TO anon, authenticated;
