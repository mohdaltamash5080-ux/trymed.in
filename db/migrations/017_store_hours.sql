-- Pharmacies manage their own weekly timings and one-off days (holiday, shorter or longer hours).
-- NULL weekly_hours means "use opens_at / closes_at every day", as before.
ALTER TABLE pharmacies ADD COLUMN IF NOT EXISTS weekly_hours jsonb;
ALTER TABLE pharmacies ADD COLUMN IF NOT EXISTS special_days jsonb NOT NULL DEFAULT '[]'::jsonb;
