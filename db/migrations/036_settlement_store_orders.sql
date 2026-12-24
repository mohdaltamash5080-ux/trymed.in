-- How many of a settlement's orders were delivered by the store itself (the rest were delivered by TRYMED's partners).
ALTER TABLE settlements ADD COLUMN store_order_count integer NOT NULL DEFAULT 0;
