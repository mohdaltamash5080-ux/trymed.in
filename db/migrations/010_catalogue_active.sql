-- Catalogue management: medicines can be withdrawn without deleting history.
ALTER TABLE medicines ADD COLUMN is_active boolean NOT NULL DEFAULT true;
ALTER TABLE medicines ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
CREATE UNIQUE INDEX medicines_identity_uniq ON medicines (lower(name), lower(COALESCE(strength,'')), lower(COALESCE(pack_size,'')), lower(COALESCE(brand,'')));
