-- =============================================================
-- 083: Ask returning visitors the small-business question once
-- -------------------------------------------------------------
-- The kiosk's "Are you part of a small business?" question (Nov 28) is
-- only asked at sign-up, so everyone registered before then skips it.
-- This records whether a person has answered it, so the kiosk can ask a
-- returning visitor exactly once and never again.
--
--   hub_attendance.in_business : true = owns / works for a small business,
--                                false = neither, NULL = not asked that visit
--   find_returning_user()      : now also returns asked_business
--
-- Safe to run more than once.
-- =============================================================

ALTER TABLE hub_attendance ADD COLUMN IF NOT EXISTS in_business boolean;

COMMENT ON COLUMN hub_attendance.in_business IS
  'Answer to the kiosk small-business question on this visit (NULL = not asked).';

-- ── Backfill: who has effectively answered already ───────────────────
-- Anyone saved as a business Owner/Employee answered "yes".
UPDATE hub_attendance
SET in_business = true
WHERE in_business IS NULL
  AND designation IN ('Owner', 'Employee');

-- Kiosk sign-ups since the new kiosk went live (2026-11-28 09:18 PH time)
-- all went through the question.
UPDATE hub_attendance
SET in_business = COALESCE(sector = 'MSME/Entrepreneur', false)
WHERE in_business IS NULL
  AND is_walk_in
  AND manually_added_by IS NULL
  AND created_at >= '2026-11-28 01:18:30+00';

CREATE INDEX IF NOT EXISTS hub_attendance_mobile_answered_idx
  ON hub_attendance (mobile_number) WHERE in_business IS NOT NULL;

-- ── Lookup: same as 075, plus asked_business ─────────────────────────
-- Return columns change, so drop/recreate and restate the grant.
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
  creative_domains TEXT[],
  asked_business BOOLEAN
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
    CASE
      WHEN a.creative_domains IS NOT NULL AND cardinality(a.creative_domains) > 0 THEN a.creative_domains::text[]
      WHEN a.creative_domain IS NOT NULL AND a.creative_domain <> '' THEN ARRAY[a.creative_domain::text]
      ELSE ARRAY[]::text[]
    END,
    EXISTS (
      SELECT 1 FROM hub_attendance b
      WHERE b.mobile_number = p_mobile AND b.in_business IS NOT NULL
    )
  FROM hub_attendance a
  -- 11 digits only: refuse partial numbers so the kiosk can't be used to
  -- fish with wildcards or short prefixes.
  WHERE p_mobile ~ '^\d{11}$'
    AND a.mobile_number = p_mobile
  ORDER BY a.check_in_time DESC
  LIMIT 1;
$$ LANGUAGE sql STABLE;

GRANT EXECUTE ON FUNCTION find_returning_user(VARCHAR) TO anon, authenticated;
