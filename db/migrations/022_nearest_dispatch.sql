-- Nearest-pharmacy dispatch: an order is offered to the pharmacy with the shortest delivery time first,
-- then passed to the next one if nobody accepts within the offer window.
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS dispatch_mode text NOT NULL DEFAULT 'chosen' CHECK (dispatch_mode IN ('chosen','nearest')),
  ADD COLUMN IF NOT EXISTS offer_since timestamptz;

CREATE TABLE IF NOT EXISTS order_offers (
  id bigserial PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  pharmacy_id uuid NOT NULL REFERENCES pharmacies(id),
  rank int NOT NULL,
  distance_m int,
  travel_seconds int,
  eta_source text NOT NULL DEFAULT 'estimate' CHECK (eta_source IN ('road','estimate')),
  offered_at timestamptz NOT NULL DEFAULT now(),
  outcome text NOT NULL DEFAULT 'offered' CHECK (outcome IN ('offered','accepted','declined','timed_out','cancelled')),
  resolved_at timestamptz
);
CREATE INDEX IF NOT EXISTS order_offers_order_idx ON order_offers (order_id, id);
CREATE INDEX IF NOT EXISTS order_offers_pharmacy_idx ON order_offers (pharmacy_id, offered_at DESC);
CREATE INDEX IF NOT EXISTS orders_nearest_open_idx ON orders (offer_since) WHERE status = 'placed' AND dispatch_mode = 'nearest';
