-- "Remind me to order this again": chosen by the customer, per delivered order, with their own interval.
-- No medicine names are ever put in the reminder text.
CREATE TABLE refill_reminders (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  order_id uuid NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  remind_at timestamptz NOT NULL,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX refill_reminders_due_idx ON refill_reminders (remind_at) WHERE sent_at IS NULL;
CREATE INDEX refill_reminders_user_idx ON refill_reminders (user_id);
