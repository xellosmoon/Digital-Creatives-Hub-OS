-- =============================================================
-- Migration 079: Count MSMEs by business, not by person
-- =============================================================
-- The check-in kiosk now records people who WORK FOR a small business
-- (designation 'Employee'), not just owners. An owner and two staff from
-- the same bakery should be 1 MSME served, not 3 — so the homepage's
-- "MSMEs supported" now counts different business names. A check-in with
-- no business name still counts as its own.
--
-- Same function, same columns and grants as migration 077; only the msmes
-- column changes. Safe to run more than once.
-- =============================================================

CREATE OR REPLACE FUNCTION get_public_monthly_stats(p_months INT DEFAULT 12)
RETURNS TABLE (
  month_start DATE,
  creatives INT,        -- different people who checked in that month
  new_creatives INT,    -- of those, first-ever visit that month
  total_creatives INT,  -- everyone who has ever checked in, up to that month
  msmes INT,            -- different MSME businesses served that month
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
      a.sector,
      NULLIF(lower(trim(COALESCE(a.organization, ''))), '') AS business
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
    (SELECT count(DISTINCT COALESCE(v.business, 'who:' || v.who)) FROM visits v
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
