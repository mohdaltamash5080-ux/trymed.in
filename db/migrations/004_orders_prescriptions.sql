-- Phase 4: prescriptions, pharmacist review, callbacks, quotations, orders
CREATE TYPE prescription_status AS ENUM ('uploaded','awaiting_review','under_review','clarification_required','approved','rejected','expired');
CREATE TYPE quotation_status AS ENUM ('sent','accepted','rejected','expired','ordered');
CREATE TYPE order_status AS ENUM ('placed','prescription_review','pharmacy_confirmed','packing','ready_for_pickup','delivery_assigned',
  'picked_up','out_for_delivery','delivered','cancelled','delivery_failed','refund_initiated','refunded');
CREATE TYPE callback_status AS ENUM ('requested','contacted','closed');

-- A prescription is shared with exactly ONE pharmacy, chosen by the customer, with recorded consent.
CREATE TABLE prescriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  patient_id uuid REFERENCES patient_profiles(id) ON DELETE SET NULL,
  patient_name text NOT NULL,
  pharmacy_id uuid NOT NULL REFERENCES pharmacies(id),
  address_id uuid REFERENCES addresses(id) ON DELETE SET NULL,
  instructions text,
  status prescription_status NOT NULL DEFAULT 'awaiting_review',
  reviewed_by uuid REFERENCES users(id),
  review_note text,
  valid_until date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX prescriptions_user_idx ON prescriptions(user_id, created_at DESC);
CREATE INDEX prescriptions_pharmacy_idx ON prescriptions(pharmacy_id, status);

CREATE TABLE prescription_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prescription_id uuid NOT NULL REFERENCES prescriptions(id) ON DELETE CASCADE,
  storage_key text NOT NULL UNIQUE,
  original_name text NOT NULL,
  mime text NOT NULL,
  size_bytes int NOT NULL CHECK (size_bytes > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE prescription_reviews (
  id bigserial PRIMARY KEY,
  prescription_id uuid NOT NULL REFERENCES prescriptions(id) ON DELETE CASCADE,
  reviewer_user_id uuid NOT NULL REFERENCES users(id),
  action text NOT NULL,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE consent_records ADD COLUMN prescription_id uuid REFERENCES prescriptions(id) ON DELETE SET NULL,
                            ADD COLUMN pharmacy_id uuid REFERENCES pharmacies(id) ON DELETE SET NULL;

CREATE TABLE conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prescription_id uuid UNIQUE NOT NULL REFERENCES prescriptions(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE messages (
  id bigserial PRIMARY KEY,
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_user_id uuid NOT NULL REFERENCES users(id),
  sender_kind text NOT NULL CHECK (sender_kind IN ('customer','pharmacist')),
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX messages_conv_idx ON messages(conversation_id, id);

CREATE TABLE callback_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  pharmacy_id uuid NOT NULL REFERENCES pharmacies(id),
  concern text NOT NULL CHECK (length(concern) BETWEEN 3 AND 500),
  phone text NOT NULL CHECK (phone ~ '^\+91[6-9][0-9]{9}$'),
  status callback_status NOT NULL DEFAULT 'requested',
  note text,
  handled_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX callbacks_pharmacy_idx ON callback_requests(pharmacy_id, status);

CREATE TABLE quotations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prescription_id uuid NOT NULL REFERENCES prescriptions(id) ON DELETE CASCADE,
  pharmacy_id uuid NOT NULL REFERENCES pharmacies(id),
  created_by uuid NOT NULL REFERENCES users(id),
  status quotation_status NOT NULL DEFAULT 'sent',
  substitutes_accepted boolean NOT NULL DEFAULT false,
  valid_until timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE quotation_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quotation_id uuid NOT NULL REFERENCES quotations(id) ON DELETE CASCADE,
  inventory_id uuid NOT NULL REFERENCES pharmacy_inventory(id),
  medicine_id uuid NOT NULL REFERENCES medicines(id),
  quantity int NOT NULL CHECK (quantity BETWEEN 1 AND 20),
  unit_price_paise int NOT NULL CHECK (unit_price_paise > 0),
  mrp_paise int NOT NULL CHECK (mrp_paise > 0),
  is_substitute boolean NOT NULL DEFAULT false,
  substitute_note text
);

CREATE TABLE orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number text NOT NULL UNIQUE,
  user_id uuid NOT NULL REFERENCES users(id),
  pharmacy_id uuid NOT NULL REFERENCES pharmacies(id),
  address_id uuid REFERENCES addresses(id) ON DELETE SET NULL,
  delivery_address text NOT NULL,           -- snapshot at order time
  delivery_pincode text NOT NULL,
  delivery_location geography(Point,4326) NOT NULL,
  status order_status NOT NULL DEFAULT 'placed',
  payment_method text NOT NULL CHECK (payment_method IN ('cod')),   -- online methods arrive with the payments phase
  payment_status text NOT NULL DEFAULT 'cod_pending',
  items_total_paise int NOT NULL CHECK (items_total_paise > 0),
  delivery_fee_paise int NOT NULL CHECK (delivery_fee_paise >= 0),
  platform_fee_paise int NOT NULL CHECK (platform_fee_paise >= 0),
  total_paise int NOT NULL CHECK (total_paise = items_total_paise + delivery_fee_paise + platform_fee_paise),
  prescription_id uuid REFERENCES prescriptions(id),
  quotation_id uuid REFERENCES quotations(id),
  stock_deducted boolean NOT NULL DEFAULT false,
  idempotency_key text,
  cancel_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, idempotency_key)
);
CREATE INDEX orders_user_idx ON orders(user_id, created_at DESC);
CREATE INDEX orders_pharmacy_idx ON orders(pharmacy_id, status);

CREATE TABLE order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  inventory_id uuid NOT NULL REFERENCES pharmacy_inventory(id),
  medicine_id uuid NOT NULL REFERENCES medicines(id),
  name text NOT NULL,
  quantity int NOT NULL CHECK (quantity BETWEEN 1 AND 20),
  unit_price_paise int NOT NULL CHECK (unit_price_paise > 0),
  mrp_paise int NOT NULL CHECK (mrp_paise > 0),
  requires_prescription boolean NOT NULL
);
CREATE TABLE order_status_history (
  id bigserial PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status order_status NOT NULL,
  note text,
  actor_user_id uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX order_history_idx ON order_status_history(order_id, id);
