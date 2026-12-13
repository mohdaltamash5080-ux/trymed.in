-- Reminders already sent, so each one goes out once (a stage is a step of the reminder ladder for one waiting item).
CREATE TABLE IF NOT EXISTS reminders_sent (
  kind text NOT NULL,            -- 'prescription', 'callback', 'quotation'
  entity_id uuid NOT NULL,
  stage int NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (kind, entity_id, stage)
);
