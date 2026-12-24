-- Partners accept the TRYMED partner agreement after approval and before they start work.
-- Partners already approved when this was introduced are grandfathered: they keep working, and are asked to accept on their next visit.
ALTER TABLE pharmacies ADD COLUMN agreement_version text, ADD COLUMN agreement_signed_at timestamptz, ADD COLUMN agreement_signed_name text, ADD COLUMN agreement_grandfathered boolean NOT NULL DEFAULT false;
ALTER TABLE delivery_partners ADD COLUMN agreement_version text, ADD COLUMN agreement_signed_at timestamptz, ADD COLUMN agreement_signed_name text, ADD COLUMN agreement_grandfathered boolean NOT NULL DEFAULT false;
UPDATE pharmacies SET agreement_grandfathered = true WHERE verification_status = 'approved';
UPDATE delivery_partners SET agreement_grandfathered = true WHERE status = 'approved';

-- Every acceptance is kept: who, when, which version, from where. Rows are never changed or removed.
CREATE TABLE agreement_acceptances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('pharmacy','delivery')),
  subject_id uuid NOT NULL,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  version text NOT NULL,
  signed_name text NOT NULL,
  ip text,
  user_agent text,
  accepted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX agreement_acceptances_subject_idx ON agreement_acceptances(kind, subject_id, accepted_at DESC);
