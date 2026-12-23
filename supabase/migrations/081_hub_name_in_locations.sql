-- =============================================================
-- Migration 081: Use the proper name, Digital Creatives Hub
-- =============================================================
-- DTI flagged "Digital Creatives Innovation Hub" (DCIH). Gadget locations
-- were stored as 'DCIH Storage' / 'Inside DCIH' / 'Outside DCIH'.
-- This renames them to 'Hub Storage' / 'Inside the Hub' / 'Outside the Hub'
-- and updates the two triggers that write them.
-- Asset tags DCIH-… become DCH-… (see the end of this file).
-- Safe to run more than once.
-- =============================================================

ALTER TABLE items ALTER COLUMN current_location SET DEFAULT 'Hub Storage';

CREATE OR REPLACE FUNCTION public.set_item_location_on_borrow()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  UPDATE items
  SET current_location = COALESCE(NEW.destination_location,
    CASE WHEN NEW.usage_type = 'inside' THEN 'Inside the Hub' ELSE 'Outside the Hub' END)
  WHERE id = NEW.item_id;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.reset_item_location_on_return()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.status = 'returned' AND OLD.status != 'returned' THEN
    UPDATE items
    SET current_location = 'Hub Storage'
    WHERE id = NEW.item_id;
  END IF;

  IF NEW.status IN ('active', 'approved') AND OLD.status NOT IN ('active', 'approved') THEN
    UPDATE items
    SET current_location = COALESCE(NEW.destination_location,
      CASE WHEN NEW.usage_type = 'inside' THEN 'Inside the Hub' ELSE 'Outside the Hub' END)
    WHERE id = NEW.item_id;
  END IF;

  RETURN NEW;
END;
$$;

UPDATE items SET current_location = 'Hub Storage'     WHERE current_location = 'DCIH Storage';
UPDATE items SET current_location = 'Inside the Hub'  WHERE current_location = 'Inside DCIH';
UPDATE items SET current_location = 'Outside the Hub' WHERE current_location = 'Outside DCIH';

-- Asset tags: DCIH-HPC-3 → DCH-HPC-3 (borrowing forms, exports and the
-- admin screens all read this one column). Skips any tag whose new name
-- is already taken, so it can't clash.
UPDATE items i
SET asset_tag = 'DCH-' || substr(i.asset_tag, 6)
WHERE i.asset_tag LIKE 'DCIH-%'
  AND NOT EXISTS (SELECT 1 FROM items x WHERE x.asset_tag = 'DCH-' || substr(i.asset_tag, 6));
