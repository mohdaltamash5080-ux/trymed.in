-- Optional per-pharmacy commission override (basis points). NULL = use the platform rate from settings.
ALTER TABLE pharmacies ADD COLUMN IF NOT EXISTS commission_bps integer CHECK (commission_bps IS NULL OR commission_bps BETWEEN 0 AND 5000);
