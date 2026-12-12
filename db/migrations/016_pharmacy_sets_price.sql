-- Reversal of 015's pricing: the pharmacy decides its own price. The admin catalogue only lists names.
ALTER TABLE medicines DROP COLUMN IF EXISTS mrp_paise;
