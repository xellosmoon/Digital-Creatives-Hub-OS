-- =============================================================
-- Migration 075: Restore returning-visitor recognition at the kiosk
--                (without re-opening the attendance PII leak)
-- =============================================================
-- Bug: since 064 (Sep 14) the check-in kiosk stopped recognising returning
-- visitors — everyone had to retype their details every visit, and every
-- check-in was recorded as a first-time "walk-in".
--
-- Cause: the kiosk looks a visitor up with find_returning_user(). That
-- function ran with the CALLER's permissions, and the caller is an
-- anonymous guest. 064 rightly closed the open "anyone can read
-- hub_attendance" policy, so the lookup silently started returning nothing.
--
-- Fix, keeping 064's protection:
--   1. find_returning_user() runs with its own permissions again, but only
--      hands the kiosk what it needs to say "Is this you?": the name, the
--      non-sensitive profile fields, and a MASKED email ("j•••@gmail.com").
--      It no longer returns the real email, gender or age at all — so
--      typing someone else's number reveals a name and a masked email,
--      nothing more.
--   2. A BEFORE INSERT trigger copies the visitor's real email / gender /
--      age (and any other blank profile field) from their latest visit when
--      the kiosk leaves them blank. The kiosk never needs to see them.
--   3. One-off repair of the walk-in flag for kiosk check-ins since the bug.
--
-- Both functions are SECURITY DEFINER with a fixed search_path, and the
-- lookup is dropped/recreated (its return columns change), so the GRANT is
-- restated — see MIGRATION_CHECKLIST.md.
-- =============================================================

-- ── 1. Lookup: name + masked contact only ────────────────────────────
DROP FUNCTION IF EXISTS find_returning_user(VARCHAR);

CREATE FUNCTION find_returning_user(p_mobile VARCHAR)
RETURNS TABLE (
  full_name TEXT,
  masked_email TEXT,
  has_email BOOLEAN,
  has_gender BOOLEAN,
  has_age BOOLEAN,
  sector TEXT,
  organization TEXT,
  designation TEXT,
  creative_domains TEXT[]
)
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    a.full_name::text,
    CASE
      WHEN a.email IS NULL OR position('@' IN a.email) < 2 THEN NULL
      ELSE left(a.email, 1) || '•••' || substr(a.email, position('@' IN a.email))
    END,
    a.email IS NOT NULL AND a.email <> '',
    a.gender IS NOT NULL AND a.gender <> '',
    a.age IS NOT NULL,
    a.sector::text,
    a.organization::text,
    a.designation::text,
    -- Newer rows use creative_domains; very old ones only had the single
    -- legacy creative_domain column.
    CASE
      WHEN a.creative_domains IS NOT NULL AND cardinality(a.creative_domains) > 0 THEN a.creative_domains::text[]
      WHEN a.creative_domain IS NOT NULL AND a.creative_domain <> '' THEN ARRAY[a.creative_domain::text]
      ELSE ARRAY[]::text[]
    END
  FROM hub_attendance a
  -- 11 digits only: refuse partial numbers so the kiosk can't be used to
  -- fish with wildcards or short prefixes.
  WHERE p_mobile ~ '^\d{11}$'
    AND a.mobile_number = p_mobile
  ORDER BY a.check_in_time DESC
  LIMIT 1;
$$ LANGUAGE sql STABLE;

GRANT EXECUTE ON FUNCTION find_returning_user(VARCHAR) TO anon, authenticated;

-- ── 2. Fill a returning visitor's blanks from their last visit ───────
CREATE OR REPLACE FUNCTION fill_returning_visitor_profile()
RETURNS TRIGGER
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  prev hub_attendance%ROWTYPE;
BEGIN
  IF NEW.mobile_number IS NULL OR NEW.mobile_number = '' THEN
    RETURN NEW;
  END IF;

  SELECT * INTO prev
  FROM hub_attendance
  WHERE mobile_number = NEW.mobile_number
  ORDER BY check_in_time DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  -- Same number, different person ("No, this isn't me" at the kiosk, or a
  -- shared/recycled number): don't hand them the previous owner's details.
  -- The kiosk marks a visitor it recognised (who tapped "Yes, this is me")
  -- as is_walk_in = false — that visitor may have corrected their name, so
  -- the name check only applies to unrecognised check-ins.
  IF NEW.is_walk_in
     AND NEW.full_name IS NOT NULL AND NEW.full_name <> ''
     AND lower(trim(NEW.full_name)) <> lower(trim(COALESCE(prev.full_name, ''))) THEN
    RETURN NEW;
  END IF;

  -- Only blanks are filled — anything the visitor typed this time wins.
  IF NEW.email IS NULL OR NEW.email = '' THEN NEW.email := prev.email; END IF;
  IF NEW.gender IS NULL OR NEW.gender = '' THEN NEW.gender := prev.gender; END IF;
  IF NEW.age IS NULL THEN NEW.age := prev.age; END IF;
  IF NEW.full_name IS NULL OR NEW.full_name = '' THEN NEW.full_name := prev.full_name; END IF;
  IF NEW.sector IS NULL OR NEW.sector = '' THEN NEW.sector := prev.sector; END IF;
  IF NEW.organization IS NULL OR NEW.organization = '' THEN NEW.organization := prev.organization; END IF;
  IF NEW.designation IS NULL OR NEW.designation = '' THEN NEW.designation := prev.designation; END IF;
  IF NEW.creative_domains IS NULL OR cardinality(NEW.creative_domains) = 0 THEN
    NEW.creative_domains := prev.creative_domains;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_fill_returning_visitor_profile ON hub_attendance;
CREATE TRIGGER trg_fill_returning_visitor_profile
  BEFORE INSERT ON hub_attendance
  FOR EACH ROW EXECUTE FUNCTION fill_returning_visitor_profile();

-- ── 3. Repair the walk-in flag since the bug ─────────────────────────
-- Kiosk check-ins mark a visitor "walk-in" when they're NOT recognised.
-- While the lookup was broken, returning visitors were all marked walk-in.
-- Re-mark kiosk rows (not staff-added ones) from Sep 14 on whose phone
-- number had already checked in before.
UPDATE hub_attendance a
SET is_walk_in = false
WHERE a.is_walk_in = true
  AND a.manually_added_by IS NULL
  AND a.check_in_time >= '2026-09-14'
  AND a.mobile_number IS NOT NULL
  AND a.mobile_number <> ''
  AND EXISTS (
    SELECT 1 FROM hub_attendance b
    WHERE b.mobile_number = a.mobile_number
      AND b.check_in_time < a.check_in_time
  );
