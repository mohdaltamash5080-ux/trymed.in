-- Phase 5: payments, refunds, invoices, delivery partners, assignments, tracking
ALTER TYPE order_status ADD VALUE IF NOT EXISTS 'awaiting_payment' BEFORE 'placed';
CREATE TYPE partner_status AS ENUM ('submitted','under_verification','approved','rejected','suspended');
