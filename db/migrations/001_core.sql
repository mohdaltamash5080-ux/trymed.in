-- TRYMED core schema (Phases 1-2). Requires PostgreSQL 14+ with PostGIS.
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS citext;

CREATE TYPE user_role AS ENUM ('customer','pharmacy_owner','pharmacist','pharmacy_staff','delivery_partner','admin');
CREATE TYPE verification_status AS ENUM ('submitted','under_verification','additional_documents_required','approved','rejected','suspended');
CREATE TYPE address_label AS ENUM ('home','work','other');

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  role user_role NOT NULL DEFAULT 'customer',
  full_name text NOT NULL CHECK (length(full_name) BETWEEN 1 AND 120),
  mobile text UNIQUE CHECK (mobile ~ '^\+91[6-9][0-9]{9}$'),
  email citext UNIQUE,
  password_hash text,
  google_sub text UNIQUE,
  mobile_verified_at timestamptz,
  is_demo boolean NOT NULL DEFAULT false,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (mobile IS NOT NULL OR email IS NOT NULL)
);

CREATE TABLE customer_profiles (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  photo_url text,
  notification_prefs jsonb NOT NULL DEFAULT '{"push":true,"email":true,"sms":true}',
  payment_prefs jsonb NOT NULL DEFAULT '{}'
);

CREATE TABLE patient_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  relation text NOT NULL DEFAULT 'self',
  date_of_birth date,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE addresses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label address_label NOT NULL DEFAULT 'home',
  line1 text NOT NULL,
  line2 text,
  locality text,
  city text NOT NULL DEFAULT 'New Delhi',
  pincode text NOT NULL CHECK (pincode ~ '^[1-9][0-9]{5}$'),
  location geography(Point,4326),
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX addresses_user_idx ON addresses(user_id);
CREATE INDEX addresses_location_gix ON addresses USING gist(location);

CREATE TABLE refresh_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  user_agent text,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE otp_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mobile text NOT NULL,
  code_hash text NOT NULL,
  attempts int NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX otp_mobile_idx ON otp_challenges(mobile, created_at DESC);

CREATE TABLE pharmacies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  owner_user_id uuid REFERENCES users(id),
  address_line text NOT NULL,
  locality text,
  pincode text NOT NULL,
  location geography(Point,4326) NOT NULL,
  delivery_radius_m int NOT NULL DEFAULT 3000 CHECK (delivery_radius_m BETWEEN 500 AND 10000),
  opens_at time NOT NULL DEFAULT '09:00',
  closes_at time NOT NULL DEFAULT '22:00',
  verification_status verification_status NOT NULL DEFAULT 'submitted',
  accepting_orders boolean NOT NULL DEFAULT true,
  pharmacist_available boolean NOT NULL DEFAULT true,
  open_order_count int NOT NULL DEFAULT 0,
  avg_prep_minutes int NOT NULL DEFAULT 8,
  photo_url text,
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX pharmacies_location_gix ON pharmacies USING gist(location);
CREATE INDEX pharmacies_status_idx ON pharmacies(verification_status);

CREATE TABLE pharmacy_licences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pharmacy_id uuid NOT NULL REFERENCES pharmacies(id) ON DELETE CASCADE,
  licence_number text NOT NULL,
  valid_until date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (pharmacy_id, licence_number)
);

CREATE TABLE pharmacists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pharmacy_id uuid NOT NULL REFERENCES pharmacies(id) ON DELETE CASCADE,
  user_id uuid REFERENCES users(id),
  name text NOT NULL,
  registration_number text NOT NULL,
  UNIQUE (registration_number)
);

CREATE TABLE medicine_categories (
  id serial PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  image_url text,
  sort_order int NOT NULL DEFAULT 0
);

CREATE TABLE medicines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id int REFERENCES medicine_categories(id),
  name text NOT NULL,
  brand text,
  generic_name text,
  manufacturer text,
  composition text,
  strength text,
  pack_size text,
  requires_prescription boolean NOT NULL DEFAULT false,
  is_restricted boolean NOT NULL DEFAULT false,
  storage text,
  image_url text,
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX medicines_name_trgm ON medicines USING gin (name gin_trgm_ops);
CREATE INDEX medicines_generic_trgm ON medicines USING gin (generic_name gin_trgm_ops);
CREATE INDEX medicines_composition_trgm ON medicines USING gin (composition gin_trgm_ops);
CREATE INDEX medicines_category_idx ON medicines(category_id);

CREATE TABLE pharmacy_inventory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pharmacy_id uuid NOT NULL REFERENCES pharmacies(id) ON DELETE CASCADE,
  medicine_id uuid NOT NULL REFERENCES medicines(id),
  mrp_paise int NOT NULL CHECK (mrp_paise > 0),
  selling_price_paise int NOT NULL CHECK (selling_price_paise > 0),
  quantity int NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  reserved_quantity int NOT NULL DEFAULT 0 CHECK (reserved_quantity >= 0),
  is_available boolean NOT NULL DEFAULT true,
  UNIQUE (pharmacy_id, medicine_id),
  CHECK (selling_price_paise <= mrp_paise),
  CHECK (reserved_quantity <= quantity)
);
CREATE INDEX inventory_medicine_idx ON pharmacy_inventory(medicine_id);

CREATE TABLE medicine_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  inventory_id uuid NOT NULL REFERENCES pharmacy_inventory(id) ON DELETE CASCADE,
  batch_number text NOT NULL,
  expiry_date date NOT NULL,
  quantity int NOT NULL CHECK (quantity >= 0),
  UNIQUE (inventory_id, batch_number)
);

CREATE TABLE service_areas (
  id serial PRIMARY KEY,
  pincode text NOT NULL UNIQUE CHECK (pincode ~ '^[1-9][0-9]{5}$'),
  locality text,
  is_active boolean NOT NULL DEFAULT true
);

CREATE TABLE consent_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose text NOT NULL,
  granted boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE audit_logs (
  id bigserial PRIMARY KEY,
  actor_user_id uuid,
  action text NOT NULL,
  entity text,
  entity_id text,
  ip inet,
  created_at timestamptz NOT NULL DEFAULT now()
);
