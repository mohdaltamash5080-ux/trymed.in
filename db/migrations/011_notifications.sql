-- In-app notifications (outbox for push) and push tokens.
CREATE TABLE notifications (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  link text,
  read_at timestamptz,
  pushed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON notifications(user_id, id DESC);
CREATE INDEX notifications_unpushed_idx ON notifications(id) WHERE pushed_at IS NULL;

CREATE TABLE push_tokens (
  token text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform text NOT NULL CHECK (platform IN ('ios','android')),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX push_tokens_user_idx ON push_tokens(user_id);

-- Order events notify the customer (generic wording: never medicine names) and, on a new paid/COD order, the pharmacy team.
CREATE OR REPLACE FUNCTION notify_order_status() RETURNS trigger AS $$
DECLARE o record; t text; b text;
BEGIN
  SELECT id, user_id, pharmacy_id, order_number INTO o FROM orders WHERE id = NEW.order_id;
  t := CASE NEW.status::text
    WHEN 'placed' THEN 'Order placed'
    WHEN 'pharmacy_confirmed' THEN 'Pharmacy confirmed your order'
    WHEN 'packing' THEN 'Your order is being packed'
    WHEN 'ready_for_pickup' THEN 'Your order is ready, finding a delivery partner'
    WHEN 'delivery_assigned' THEN 'Delivery partner assigned'
    WHEN 'picked_up' THEN 'Your order was picked up'
    WHEN 'out_for_delivery' THEN 'Your order is out for delivery'
    WHEN 'delivered' THEN 'Your order was delivered'
    WHEN 'cancelled' THEN 'Your order was cancelled'
    WHEN 'delivery_failed' THEN 'Delivery could not be completed'
    WHEN 'refund_initiated' THEN 'Refund initiated'
    WHEN 'refunded' THEN 'Refund processed'
    ELSE NULL END;
  IF t IS NOT NULL THEN
    b := 'Order ' || o.order_number || CASE WHEN NEW.status::text = 'delivery_assigned' THEN '. Your delivery code is in the app.' ELSE '.' END;
    INSERT INTO notifications (user_id, kind, title, body, link) VALUES (o.user_id, 'order', t, b, '/orders/' || o.id);
  END IF;
  IF NEW.status::text = 'placed' THEN
    INSERT INTO notifications (user_id, kind, title, body, link)
      SELECT s.user_id, 'pharmacy_order', 'New order to review', 'Order ' || o.order_number || ' is waiting for your response.', '/partner/orders'
      FROM pharmacy_staff s WHERE s.pharmacy_id = o.pharmacy_id;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER order_status_notify AFTER INSERT ON order_status_history FOR EACH ROW EXECUTE FUNCTION notify_order_status();

CREATE OR REPLACE FUNCTION notify_prescription_status() RETURNS trigger AS $$
DECLARE t text;
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    t := CASE NEW.status::text
      WHEN 'approved' THEN 'Your prescription was approved'
      WHEN 'rejected' THEN 'Your prescription could not be accepted'
      WHEN 'clarification_required' THEN 'The pharmacist has a question about your prescription'
      ELSE NULL END;
    IF t IS NOT NULL THEN
      INSERT INTO notifications (user_id, kind, title, body, link) VALUES (NEW.user_id, 'prescription', t, 'Open the app to see the details.', '/prescriptions/' || NEW.id);
    END IF;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER prescription_status_notify AFTER UPDATE OF status ON prescriptions FOR EACH ROW EXECUTE FUNCTION notify_prescription_status();
