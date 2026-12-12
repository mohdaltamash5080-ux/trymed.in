-- Orders can be booked for a one-hour delivery window later (today up to 2 days ahead). NULL = deliver as soon as possible.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS scheduled_for timestamptz;
CREATE INDEX IF NOT EXISTS orders_scheduled_idx ON orders(scheduled_for) WHERE scheduled_for IS NOT NULL;
