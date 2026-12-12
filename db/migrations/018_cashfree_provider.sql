-- Online payments now go through Cashfree. Older rows may still say razorpay, so that value stays allowed in the data.
ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_provider_check;
ALTER TABLE payments ADD CONSTRAINT payments_provider_check CHECK (provider IN ('razorpay','cashfree','demo'));
