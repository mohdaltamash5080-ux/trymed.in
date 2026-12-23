-- Who delivers: TRYMED's delivery partners ('trymed') or the pharmacy's own staff ('store').
-- The order keeps the mode it was placed with, so a later change by the pharmacy never alters an order already in progress.
ALTER TABLE pharmacies ADD COLUMN delivery_mode text NOT NULL DEFAULT 'trymed' CHECK (delivery_mode IN ('trymed','store'));
ALTER TABLE orders ADD COLUMN delivery_mode text NOT NULL DEFAULT 'trymed' CHECK (delivery_mode IN ('trymed','store'));
-- Settlements: the delivery fee the store keeps on its own deliveries, and cash the store already collected on cash-on-delivery orders it delivered.
ALTER TABLE settlements ADD COLUMN store_delivery_fee_paise bigint NOT NULL DEFAULT 0;
ALTER TABLE settlements ADD COLUMN store_cash_held_paise bigint NOT NULL DEFAULT 0;
