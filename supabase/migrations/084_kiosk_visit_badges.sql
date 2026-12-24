-- 084: Visit badges on the check-in kiosk
--
-- After someone checks in, the kiosk shows "5th visit!" or, for a first
-- visit, "You're our 1,100th creative!". This function works out those two
-- numbers for one check-in.
--
-- Safe for the public kiosk: it needs the check-in's own random id, only
-- answers within an hour of it, and returns two numbers. No names, no
-- mobile numbers.
--
-- Visits are counted in days (Manila time), so checking in twice on one day
-- is one visit. Rejected check-ins don't count.
--
-- It only adds a function. No table or data is changed. If Supabase asks
-- about row level security, choose "Run without RLS".

CREATE OR REPLACE FUNCTION get_visit_badge(p_visit_id UUID)
RETURNS TABLE (visit_number INT, creative_number INT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH visits AS (
    SELECT
      a.id,
      COALESCE(NULLIF(trim(a.mobile_number), ''), 'name:' || lower(trim(COALESCE(a.full_name, '')))) AS who,
      COALESCE(a.check_in_time, a.created_at) AS at
    FROM hub_attendance a
    WHERE COALESCE(a.status::text, '') <> 'rejected'
  ),
  this_visit AS (
    SELECT v.who, v.at
    FROM visits v
    WHERE v.id = p_visit_id
      AND v.at > now() - INTERVAL '1 hour'
  ),
  firsts AS (
    SELECT v.who, min(v.at) AS first_at
    FROM visits v
    GROUP BY v.who
  ),
  numbered AS (
    SELECT
      t.at,
      f.first_at,
      (
        SELECT count(DISTINCT (v.at AT TIME ZONE 'Asia/Manila')::date)
        FROM visits v
        WHERE v.who = t.who AND v.at <= t.at
      )::int AS visit_no
    FROM this_visit t
    JOIN firsts f ON f.who = t.who
  )
  SELECT
    n.visit_no,
    CASE
      WHEN n.visit_no = 1
      THEN (SELECT count(*) FROM firsts x WHERE x.first_at <= n.first_at)::int
    END
  FROM numbered n;
$$;

REVOKE ALL ON FUNCTION get_visit_badge(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION get_visit_badge(UUID) TO anon, authenticated;
