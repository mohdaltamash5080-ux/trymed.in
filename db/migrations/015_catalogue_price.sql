-- The admin sets each product's MRP in the catalogue; pharmacies only choose what they stock and how many.
-- The price a customer pays is the catalogue MRP. Expiry and batch tracking are removed.
ALTER TABLE medicines ADD COLUMN IF NOT EXISTS mrp_paise int CHECK (mrp_paise IS NULL OR mrp_paise > 0);

UPDATE medicines m SET mrp_paise = s.mrp
  FROM (SELECT medicine_id, max(mrp_paise) AS mrp FROM pharmacy_inventory GROUP BY medicine_id) s
 WHERE s.medicine_id = m.id AND m.mrp_paise IS NULL;

UPDATE pharmacy_inventory i SET mrp_paise = m.mrp_paise, selling_price_paise = m.mrp_paise
  FROM medicines m WHERE m.id = i.medicine_id AND m.mrp_paise IS NOT NULL;

DROP TABLE IF EXISTS medicine_batches;
