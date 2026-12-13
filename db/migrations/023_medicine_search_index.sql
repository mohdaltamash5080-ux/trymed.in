-- One trigram index over everything a pharmacist types when looking for a medicine (name, ingredient, strength, brand, maker),
-- so a multi-word search such as "paracetamol 500" is answered from an index instead of reading all 240,000 rows.
CREATE INDEX IF NOT EXISTS medicines_search_trgm ON medicines USING gin (
  (lower(name || ' ' || coalesce(generic_name, '') || ' ' || coalesce(strength, '') || ' ' || coalesce(brand, '') || ' ' || coalesce(manufacturer, ''))) gin_trgm_ops
);
