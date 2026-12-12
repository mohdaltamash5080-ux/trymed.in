-- Phase 3: pharmacy partner platform
CREATE TYPE staff_role AS ENUM ('owner','pharmacist','staff');
CREATE TYPE document_kind AS ENUM ('drug_licence','pharmacist_registration','business_registration','gst','store_photo','other');

ALTER TABLE pharmacies
  ADD COLUMN owner_name text,
  ADD COLUMN contact_number text,
  ADD COLUMN contact_email citext,
  ADD COLUMN gstin text CHECK (gstin IS NULL OR gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
  ADD COLUMN bank_account_enc text,      -- AES-256-GCM encrypted account number
  ADD COLUMN bank_ifsc text CHECK (bank_ifsc IS NULL OR bank_ifsc ~ '^[A-Z]{4}0[A-Z0-9]{6}$'),
  ADD COLUMN review_note text,
  ADD COLUMN reviewed_by uuid REFERENCES users(id),
  ADD COLUMN reviewed_at timestamptz;

CREATE TABLE pharmacy_staff (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pharmacy_id uuid NOT NULL REFERENCES pharmacies(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  staff_role staff_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (pharmacy_id, user_id)
);
CREATE INDEX pharmacy_staff_user_idx ON pharmacy_staff(user_id);

-- Files live in private storage; only metadata is here. Never exposed by public URL.
CREATE TABLE pharmacy_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pharmacy_id uuid NOT NULL REFERENCES pharmacies(id) ON DELETE CASCADE,
  kind document_kind NOT NULL,
  storage_key text NOT NULL UNIQUE,
  original_name text NOT NULL,
  mime text NOT NULL,
  size_bytes int NOT NULL CHECK (size_bytes > 0),
  uploaded_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX pharmacy_documents_pharmacy_idx ON pharmacy_documents(pharmacy_id);

CREATE TABLE stock_adjustments (
  id bigserial PRIMARY KEY,
  inventory_id uuid NOT NULL REFERENCES pharmacy_inventory(id) ON DELETE CASCADE,
  delta int NOT NULL CHECK (delta <> 0),
  quantity_after int NOT NULL CHECK (quantity_after >= 0),
  reason text NOT NULL,
  actor_user_id uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX stock_adjustments_inv_idx ON stock_adjustments(inventory_id, created_at DESC);
