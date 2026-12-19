-- A customer's rating of one delivered order: the pharmacy and (if a partner delivered it) the delivery partner.
-- A row with no stars and dismissed = true means the customer chose Skip, so the pop-up is not shown again.
CREATE TABLE IF NOT EXISTS order_ratings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  pharmacy_id uuid NOT NULL REFERENCES pharmacies(id) ON DELETE CASCADE,
  partner_id uuid REFERENCES delivery_partners(id) ON DELETE SET NULL,
  pharmacy_stars smallint CHECK (pharmacy_stars BETWEEN 1 AND 5),
  delivery_stars smallint CHECK (delivery_stars BETWEEN 1 AND 5),
  pharmacy_comment text CHECK (pharmacy_comment IS NULL OR length(pharmacy_comment) <= 300),
  delivery_comment text CHECK (delivery_comment IS NULL OR length(delivery_comment) <= 300),
  dismissed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS order_ratings_pharmacy_idx ON order_ratings(pharmacy_id) WHERE pharmacy_stars IS NOT NULL;
CREATE INDEX IF NOT EXISTS order_ratings_partner_idx ON order_ratings(partner_id) WHERE delivery_stars IS NOT NULL;
