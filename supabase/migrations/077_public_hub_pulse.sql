-- =============================================================
-- Migration 077: Public "hub pulse" numbers for the homepage + calendar
-- =============================================================
-- Three read-only functions the public site can call. Each returns COUNTS
-- ONLY — never a name, number, email, business or any per-person row.
--
--   get_public_live_count()          → how many people are in the Hub now
--   get_public_monthly_stats(months) → per-month creatives / new / running
--                                      total / MSMEs / events / gadget hours
--   get_public_busy_hours(days)      → check-ins per weekday × hour, for
--                                      "Best time to visit"
--
-- hub_attendance / borrowings aren't readable by guests (062, 064), so
-- these run with their own permissions (SECURITY DEFINER, fixed
-- search_path) and GRANT EXECUTE to anon — see MIGRATION_CHECKLIST.md.
--
-- Counting rules match the admin Analytics page: one person = one mobile
-- number (or name, for staff-added rows without one); check-ins rejected at
-- the door don't count; everything in Philippine time.
-- =============================================================

-- ── 1. People in the Hub right now ───────────────────────────────────
-- Checked in today and not checked out yet. The nightly reset checks
-- everyone out, so yesterday's stragglers never inflate it.
CREATE OR REPLACE FUNCTION get_public_live_count()
RETURNS INT
LANGUAGE sql STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT count(DISTINCT COALESCE(NULLIF(trim(a.mobile_number), ''), a.id::text))::int
  FROM hub_attendance a
  WHERE a.status IN ('pending_entrance', 'active')
    AND a.check_out_time IS NULL
    AND (COALESCE(a.check_in_time, a.created_at) AT TIME ZONE 'Asia/Manila')::date
        = (now() AT TIME ZONE 'Asia/Manila')::date;
$$;

GRANT EXECUTE ON FUNCTION get_public_live_count() TO anon, authenticated;

-- ── 2. Month by month ────────────────────────────────────────────────
DROP FUNCTION IF EXISTS get_public_monthly_stats(INT);

CREATE FUNCTION get_public_monthly_stats(p_months INT DEFAULT 12)
RETURNS TABLE (
  month_start DATE,
  creatives INT,        -- different people who checked in that month
  new_creatives INT,    -- of those, first-ever visit that month
  total_creatives INT,  -- everyone who has ever checked in, up to that month
  msmes INT,            -- different MSME / entrepreneur visitors that month
  events_held INT,      -- published events with a session that month
  gadget_hours NUMERIC  -- hours of gadget loans that started that month
)
LANGUAGE sql STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH visits AS (
    SELECT
      COALESCE(NULLIF(trim(a.mobile_number), ''), 'name:' || lower(trim(COALESCE(a.full_name, '')))) AS who,
      COALESCE(a.check_in_time, a.created_at) AT TIME ZONE 'Asia/Manila' AS at_local,
      a.sector
    FROM hub_attendance a
    WHERE COALESCE(a.status::text, '') <> 'rejected'
  ),
  firsts AS (
    SELECT who, min(at_local) AS first_at FROM visits GROUP BY who
  ),
  months AS (
    SELECT gs::date AS m_start, (gs + interval '1 month')::date AS m_next
    FROM generate_series(
      date_trunc('month', now() AT TIME ZONE 'Asia/Manila')
        - make_interval(months => LEAST(GREATEST(COALESCE(p_months, 12), 1), 36) - 1),
      date_trunc('month', now() AT TIME ZONE 'Asia/Manila'),
      interval '1 month'
    ) AS gs
  )
  SELECT
    m.m_start,
    (SELECT count(DISTINCT v.who) FROM visits v
      WHERE v.at_local >= m.m_start AND v.at_local < m.m_next)::int,
    (SELECT count(*) FROM firsts f
      WHERE f.first_at >= m.m_start AND f.first_at < m.m_next)::int,
    (SELECT count(*) FROM firsts f WHERE f.first_at < m.m_next)::int,
    (SELECT count(DISTINCT v.who) FROM visits v
      WHERE v.at_local >= m.m_start AND v.at_local < m.m_next
        AND v.sector = 'MSME/Entrepreneur')::int,
    -- A multi-date event counts in every month it has a session in
    -- (event_dates); single-date events fall back to start_time.
    (SELECT count(*) FROM events e
      WHERE e.status::text = 'published'
        AND CASE
          WHEN jsonb_typeof(e.event_dates) = 'array' AND EXISTS (
            SELECT 1 FROM jsonb_array_elements(e.event_dates) d
            WHERE COALESCE(d->>'date', '') ~ '^\d{4}-\d{2}-\d{2}$'
          ) THEN EXISTS (
            SELECT 1 FROM jsonb_array_elements(e.event_dates) d
            WHERE COALESCE(d->>'date', '') ~ '^\d{4}-\d{2}-\d{2}$'
              AND (d->>'date')::date >= m.m_start
              AND (d->>'date')::date < m.m_next
          )
          ELSE (e.start_time AT TIME ZONE 'Asia/Manila')::date >= m.m_start
           AND (e.start_time AT TIME ZONE 'Asia/Manila')::date < m.m_next
        END)::int,
    COALESCE((SELECT sum(b.duration_hours) FROM borrowings b
      WHERE b.status::text IN ('approved', 'active', 'returned')
        AND (b.start_time AT TIME ZONE 'Asia/Manila') >= m.m_start
        AND (b.start_time AT TIME ZONE 'Asia/Manila') < m.m_next), 0)::numeric
  FROM months m
  ORDER BY m.m_start;
$$;

GRANT EXECUTE ON FUNCTION get_public_monthly_stats(INT) TO anon, authenticated;

-- ── 3. Busy hours (for "Best time to visit") ─────────────────────────
-- dow: 0 = Monday … 6 = Sunday. hour: 0–23, Philippine time.
DROP FUNCTION IF EXISTS get_public_busy_hours(INT);

CREATE FUNCTION get_public_busy_hours(p_days INT DEFAULT 90)
RETURNS TABLE (dow INT, hour INT, check_ins INT)
LANGUAGE sql STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    (extract(isodow FROM t) - 1)::int,
    extract(hour FROM t)::int,
    count(*)::int
  FROM (
    SELECT COALESCE(a.check_in_time, a.created_at) AT TIME ZONE 'Asia/Manila' AS t
    FROM hub_attendance a
    WHERE COALESCE(a.status::text, '') <> 'rejected'
      AND COALESCE(a.check_in_time, a.created_at)
          >= now() - make_interval(days => LEAST(GREATEST(COALESCE(p_days, 90), 7), 365))
  ) x
  GROUP BY 1, 2;
$$;

GRANT EXECUTE ON FUNCTION get_public_busy_hours(INT) TO anon, authenticated;
