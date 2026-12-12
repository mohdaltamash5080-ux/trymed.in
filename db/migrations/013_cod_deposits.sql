-- Cash-on-delivery reconciliation: cash a delivery partner hands over to TRYMED, recorded by finance.
CREATE TABLE IF NOT EXISTS cod_deposits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid NOT NULL REFERENCES delivery_partners(id),
  amount_paise integer NOT NULL CHECK (amount_paise > 0),
  reference text NOT NULL,
  recorded_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cod_deposits_partner_idx ON cod_deposits (partner_id, created_at DESC);
