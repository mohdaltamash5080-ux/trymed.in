-- Every bulk change to the prescription flag is recorded with the earlier values, so it can be undone.
CREATE TABLE IF NOT EXISTS catalogue_bulk_changes (
  id bigserial PRIMARY KEY,
  actor_user_id uuid NOT NULL REFERENCES users(id),
  filter jsonb NOT NULL,
  requires_prescription boolean NOT NULL,
  note text,
  medicine_ids uuid[] NOT NULL,
  previous boolean[] NOT NULL,       -- earlier requires_prescription, in the same order as medicine_ids
  undone_at timestamptz,
  undone_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
