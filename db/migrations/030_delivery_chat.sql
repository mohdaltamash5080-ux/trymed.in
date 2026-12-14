-- Short messages between the customer and the delivery partner while a delivery is in progress.
-- They can be read and written only while the assignment is active (accepted, picked up, out for delivery).
CREATE TABLE delivery_messages (
  id bigserial PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  sender_user_id uuid NOT NULL REFERENCES users(id),
  sender_kind text NOT NULL CHECK (sender_kind IN ('customer','partner')),
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX delivery_messages_order_idx ON delivery_messages(order_id, id);
