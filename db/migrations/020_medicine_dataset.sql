-- Medicines can come from an imported name list. source + source_id make the import safe to repeat.
ALTER TABLE medicines ADD COLUMN IF NOT EXISTS source text;
ALTER TABLE medicines ADD COLUMN IF NOT EXISTS source_id text;
ALTER TABLE medicines ADD COLUMN IF NOT EXISTS reference_price_paise int;  -- a hint only; the pharmacy states the real MRP from the pack
CREATE UNIQUE INDEX IF NOT EXISTS medicines_source_uidx ON medicines(source, source_id) WHERE source IS NOT NULL;
