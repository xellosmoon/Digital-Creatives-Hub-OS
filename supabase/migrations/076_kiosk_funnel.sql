-- =============================================================
-- Migration 076: Kiosk drop-off counter
-- =============================================================
-- The kiosk only ever recorded COMPLETED check-ins, so there was no way
-- to see how many people started and gave up, or on which question.
--
-- Each time a visitor reaches a screen, the kiosk logs one row:
-- a random per-visit id (made fresh on the tablet, not tied to the
-- person) and the screen's name. No name, number or anything personal.
--
-- Guests may only INSERT, and only known screen names. Only admins can
-- read it. The kiosk works the same if this migration isn't run — the
-- logging call just fails quietly.
-- =============================================================

CREATE TABLE IF NOT EXISTS kiosk_funnel (
  id BIGSERIAL PRIMARY KEY,
  visit_id UUID NOT NULL,
  step TEXT NOT NULL CHECK (step IN (
    'privacy', 'event', 'mobile', 'welcome', 'name', 'business',
    'business_name', 'sector', 'organization', 'domains', 'email',
    'gender', 'age', 'purpose', 'done', 'timeout'
  )),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS kiosk_funnel_created_idx ON kiosk_funnel (created_at);

ALTER TABLE kiosk_funnel ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Kiosk logs steps" ON kiosk_funnel;
CREATE POLICY "Kiosk logs steps" ON kiosk_funnel
  FOR INSERT TO anon, authenticated
  WITH CHECK (created_at > now() - interval '1 minute');

DROP POLICY IF EXISTS "Admins read kiosk funnel" ON kiosk_funnel;
CREATE POLICY "Admins read kiosk funnel" ON kiosk_funnel
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
  );

GRANT INSERT ON kiosk_funnel TO anon, authenticated;
GRANT USAGE, SELECT ON SEQUENCE kiosk_funnel_id_seq TO anon, authenticated;
GRANT SELECT ON kiosk_funnel TO authenticated;

-- ── To see the drop-off (paste into the SQL editor) ──────────────────
-- How many visits reached each screen in the last 30 days:
--
--   SELECT step, count(DISTINCT visit_id) AS visits
--   FROM kiosk_funnel
--   WHERE created_at > now() - interval '30 days'
--   GROUP BY step
--   ORDER BY visits DESC;
