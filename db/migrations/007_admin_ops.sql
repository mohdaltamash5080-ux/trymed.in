-- Phase 6: platform settings, settlements, support tickets.
CREATE TABLE platform_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_by uuid REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE settlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pharmacy_id uuid NOT NULL REFERENCES pharmacies(id),
  period_end date NOT NULL,
  order_count int NOT NULL CHECK (order_count > 0),
  gross_paise bigint NOT NULL,
  commission_bps int NOT NULL CHECK (commission_bps BETWEEN 0 AND 5000),
  commission_paise bigint NOT NULL,
  net_paise bigint NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid')),
  payment_reference text,
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz
);
CREATE INDEX settlements_pharmacy_idx ON settlements(pharmacy_id, created_at DESC);
ALTER TABLE orders ADD COLUMN settlement_id uuid REFERENCES settlements(id);
CREATE INDEX orders_settlement_idx ON orders(settlement_id);

CREATE TABLE support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_number text NOT NULL UNIQUE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  order_id uuid REFERENCES orders(id) ON DELETE SET NULL,
  category text NOT NULL CHECK (category IN ('order','payment_refund','delivery','prescription','account','other')),
  subject text NOT NULL CHECK (length(subject) BETWEEN 3 AND 150),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','resolved','closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX support_tickets_user_idx ON support_tickets(user_id, created_at DESC);
CREATE INDEX support_tickets_status_idx ON support_tickets(status, updated_at DESC);

CREATE TABLE support_messages (
  id bigserial PRIMARY KEY,
  ticket_id uuid NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  author_user_id uuid NOT NULL REFERENCES users(id),
  from_staff boolean NOT NULL DEFAULT false,
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX support_messages_ticket_idx ON support_messages(ticket_id, id);
