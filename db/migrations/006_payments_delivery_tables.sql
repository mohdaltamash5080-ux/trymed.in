-- (enum additions live in 005 so they are committed before use)
ALTER TABLE orders DROP CONSTRAINT orders_payment_method_check;
ALTER TABLE orders ADD CONSTRAINT orders_payment_method_check CHECK (payment_method IN ('cod','online'));
ALTER TABLE orders ADD COLUMN payment_expires_at timestamptz,
                   ADD COLUMN delivery_otp_enc text,                 -- AES-GCM; the customer reads it, the partner must type it
                   ADD COLUMN delivery_otp_attempts int NOT NULL DEFAULT 0,
                   ADD COLUMN delivered_at timestamptz;

-- Products that need refrigerated transport cannot be delivered by our bike fleet.
ALTER TABLE medicines ADD COLUMN requires_cold_chain boolean NOT NULL DEFAULT false;

CREATE TABLE payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('razorpay','demo')),
  provider_order_id text NOT NULL,
  provider_payment_id text,
  amount_paise int NOT NULL CHECK (amount_paise > 0),
  status text NOT NULL DEFAULT 'created' CHECK (status IN ('created','paid','failed')),
  method text,
  failure_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz,
  UNIQUE (provider, provider_order_id)
);
CREATE INDEX payments_order_idx ON payments(order_id);

CREATE TABLE refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  payment_id uuid NOT NULL REFERENCES payments(id),
  amount_paise int NOT NULL CHECK (amount_paise > 0),
  status text NOT NULL DEFAULT 'initiated' CHECK (status IN ('initiated','processed','failed')),
  provider_refund_id text,
  reason text NOT NULL,
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);
CREATE UNIQUE INDEX refunds_one_per_payment ON refunds(payment_id) WHERE status <> 'failed';

CREATE TABLE invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  invoice_number text NOT NULL UNIQUE,
  issued_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE processed_webhooks (event_id text PRIMARY KEY, received_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE delivery_partners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  vehicle_type text NOT NULL CHECK (vehicle_type IN ('bike','scooter','bicycle')),
  vehicle_number text,
  licence_number text,
  bank_account_enc text,
  bank_ifsc text CHECK (bank_ifsc IS NULL OR bank_ifsc ~ '^[A-Z]{4}0[A-Z0-9]{6}$'),
  service_pincode text NOT NULL CHECK (service_pincode ~ '^[1-9][0-9]{5}$'),
  status partner_status NOT NULL DEFAULT 'submitted',
  is_online boolean NOT NULL DEFAULT false,
  last_location geography(Point,4326),
  last_seen timestamptz,
  review_note text,
  reviewed_by uuid REFERENCES users(id),
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX delivery_partners_loc_gix ON delivery_partners USING gist(last_location);

CREATE TABLE delivery_partner_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid NOT NULL REFERENCES delivery_partners(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('identity','driving_licence','vehicle_rc','profile_photo')),
  storage_key text NOT NULL UNIQUE,
  original_name text NOT NULL,
  mime text NOT NULL,
  size_bytes int NOT NULL CHECK (size_bytes > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE delivery_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  partner_id uuid NOT NULL REFERENCES delivery_partners(id),
  status text NOT NULL DEFAULT 'accepted' CHECK (status IN ('accepted','picked_up','out_for_delivery','delivered','failed','released')),
  earning_paise int NOT NULL DEFAULT 0 CHECK (earning_paise >= 0),
  failure_reason text,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  picked_up_at timestamptz,
  delivered_at timestamptz
);
-- An order can have only ONE live assignment: this makes "first partner to accept wins" atomic.
CREATE UNIQUE INDEX one_active_assignment_per_order ON delivery_assignments(order_id) WHERE status IN ('accepted','picked_up','out_for_delivery','delivered');
CREATE INDEX delivery_assignments_partner_idx ON delivery_assignments(partner_id, accepted_at DESC);

CREATE TABLE delivery_tracking (
  id bigserial PRIMARY KEY,
  assignment_id uuid NOT NULL REFERENCES delivery_assignments(id) ON DELETE CASCADE,
  location geography(Point,4326) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX delivery_tracking_idx ON delivery_tracking(assignment_id, id DESC);
