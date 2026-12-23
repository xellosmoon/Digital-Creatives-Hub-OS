-- =============================================================
-- 082: Opportunities page (job, freelance and upskilling sites)
-- -------------------------------------------------------------
-- Powers /opportunities and the homepage "Your next big break" band.
-- Staff add, edit, hide, reorder and star sites at /admin/opportunities.
--
--   category  : freelance | ph | creative | upskill   (page sections)
--   color     : a gradient preset name from src/lib/opportunities.ts
--   logo_url  : optional uploaded logo; blank = use the site's own icon
--
-- Logos uploaded from the admin screen go into the existing public
-- 'gallery' bucket under opportunities/ (admins can already write there).
-- Safe to run more than once.
-- =============================================================

CREATE TABLE IF NOT EXISTS opportunity_links (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  url         text NOT NULL,
  blurb       text NOT NULL DEFAULT '',
  category    text NOT NULL DEFAULT 'freelance'
              CHECK (category IN ('freelance', 'ph', 'creative', 'upskill')),
  color       text NOT NULL DEFAULT 'ocean',
  emoji       text NOT NULL DEFAULT '💼',
  tags        text[] NOT NULL DEFAULT '{}',
  staff_pick  boolean NOT NULL DEFAULT false,
  logo_url    text,
  sort_order  int  NOT NULL DEFAULT 0,
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE opportunity_links ENABLE ROW LEVEL SECURITY;

-- Everyone sees the live list; admins also see hidden ones.
DROP POLICY IF EXISTS "Anyone can see live opportunities" ON opportunity_links;
CREATE POLICY "Anyone can see live opportunities" ON opportunity_links
  FOR SELECT USING (
    is_active
    OR EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role::text = 'admin')
  );

DROP POLICY IF EXISTS "Admins manage opportunities" ON opportunity_links;
CREATE POLICY "Admins manage opportunities" ON opportunity_links
  FOR ALL USING (
    EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role::text = 'admin')
  ) WITH CHECK (
    EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role::text = 'admin')
  );

GRANT SELECT ON opportunity_links TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON opportunity_links TO authenticated;

DROP TRIGGER IF EXISTS update_opportunity_links_updated_at ON opportunity_links;
CREATE TRIGGER update_opportunity_links_updated_at
  BEFORE UPDATE ON opportunity_links
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE INDEX IF NOT EXISTS opportunity_links_live_idx
  ON opportunity_links (category, sort_order) WHERE is_active;

-- Starting set. Only seeded into an empty table, so re-running never
-- brings back sites staff deleted.
INSERT INTO opportunity_links (name, url, blurb, category, color, emoji, tags, staff_pick, sort_order)
SELECT * FROM (VALUES
  ('OnlineJobs.ph', 'https://www.onlinejobs.ph', 'Long-term remote work for employers abroad, made for Filipinos.', 'freelance', 'ocean', '🏝️', ARRAY['Free','Remote','Beginner-friendly'], true, 0),
  ('Upwork', 'https://www.upwork.com', 'Project-based gigs from all over the world.', 'freelance', 'forest', '🚀', ARRAY['Remote','Projects'], false, 10),
  ('Fiverr', 'https://www.fiverr.com', 'Package your skill as a service and let buyers come to you.', 'freelance', 'mint', '🛍️', ARRAY['Remote','Sell services'], false, 20),
  ('Freelancer', 'https://www.freelancer.com', 'Bid on projects and contests in every field.', 'freelance', 'sky', '🎯', ARRAY['Remote','Contests'], false, 30),

  ('LinkedIn', 'https://www.linkedin.com/jobs', 'Build your network and land full-time roles.', 'ph', 'royal', '🤝', ARRAY['Free','Networking'], true, 0),
  ('JobStreet', 'https://ph.jobstreet.com', 'The go-to board for jobs across the Philippines.', 'ph', 'grape', '🏢', ARRAY['Free','Full-time'], false, 10),
  ('Indeed PH', 'https://ph.indeed.com', 'Search thousands of local listings in one place.', 'ph', 'ink', '🔎', ARRAY['Free','All industries'], false, 20),
  ('Kalibrr', 'https://www.kalibrr.com', 'Tech, startup and BPO roles with quick applications.', 'ph', 'candy', '⚡', ARRAY['Free','Tech'], false, 30),

  ('Behance', 'https://www.behance.net', 'Put your portfolio where studios and hiring teams browse.', 'creative', 'royal', '🖼️', ARRAY['Portfolio','Jobs board'], true, 0),
  ('Dribbble', 'https://dribbble.com', 'Design shots, freelance requests and full-time gigs.', 'creative', 'berry', '🏀', ARRAY['Design','Portfolio'], false, 10),
  ('ArtStation', 'https://www.artstation.com', 'Home base for illustrators, 3D and game artists.', 'creative', 'sky', '🐉', ARRAY['Art','3D','Games'], false, 20),
  ('99designs', 'https://99designs.com', 'Win design contests and turn them into repeat work.', 'creative', 'sunset', '🏆', ARRAY['Design','Contests'], false, 30),

  ('PhilJobNet', 'https://philjobnet.gov.ph', 'DOLE''s official job-matching portal.', 'upskill', 'fire', '🏛️', ARRAY['Gov''t','Free'], true, 0),
  ('TESDA Online', 'https://e-tesda.gov.ph', 'Free online courses, from digital marketing to coding.', 'upskill', 'flag', '📚', ARRAY['Free','Certificates'], false, 10),
  ('CSC Career Portal', 'https://csc.gov.ph/career', 'Open positions in government offices.', 'upskill', 'ink', '🗂️', ARRAY['Gov''t','Full-time'], false, 20),
  ('Canva Design School', 'https://www.canva.com/designschool', 'Free bite-sized design lessons for beginners.', 'upskill', 'candy', '✏️', ARRAY['Free','Design'], false, 30)
) AS v(name, url, blurb, category, color, emoji, tags, staff_pick, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM opportunity_links);
