-- Pharmacies may propose a medicine that is missing from the catalogue; it stays hidden until an admin approves it.
ALTER TABLE medicines ADD COLUMN IF NOT EXISTS added_by_pharmacy_id uuid REFERENCES pharmacies(id) ON DELETE SET NULL;
ALTER TABLE medicines ADD COLUMN IF NOT EXISTS listing_status text NOT NULL DEFAULT 'approved' CHECK (listing_status IN ('pending','approved','rejected'));
ALTER TABLE medicines ADD COLUMN IF NOT EXISTS listing_note text;
CREATE INDEX IF NOT EXISTS medicines_listing_pending_idx ON medicines(created_at) WHERE listing_status = 'pending';

-- Catalogue photos are uploaded by admins (no pharmacy). One admin photo per medicine; it is approved on upload.
ALTER TABLE medicine_images ALTER COLUMN pharmacy_id DROP NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS medicine_images_admin_uidx ON medicine_images(medicine_id) WHERE pharmacy_id IS NULL;
