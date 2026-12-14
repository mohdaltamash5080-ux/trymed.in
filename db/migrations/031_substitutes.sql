-- Same-medicine key used to suggest in-stock alternatives: identical ingredients AND strengths (order ignored),
-- the same dose form (tablet, syrup, ...) and the same release type (plain, SR, XR, DT ...).
-- Rows with no composition or no recognisable form get no key, so they are never matched.
CREATE OR REPLACE FUNCTION med_sub_key(comp text, pack text, nm text) RETURNS text AS $$
  SELECT CASE
    WHEN comp IS NULL OR btrim(comp) = '' OR (regexp_match(lower(coalesce(pack,'')), '(tablet|capsule|syrup|suspension|injection|gel|cream|ointment|drops|lotion|powder|inhaler|spray|solution)')) IS NULL THEN NULL
    ELSE (SELECT string_agg(x, '+' ORDER BY x) FROM unnest(string_to_array(lower(regexp_replace(comp, '\s+', '', 'g')), '+')) x)
         || '|' || (regexp_match(lower(pack), '(tablet|capsule|syrup|suspension|injection|gel|cream|ointment|drops|lotion|powder|inhaler|spray|solution)'))[1]
         || '|' || coalesce((regexp_match(lower(coalesce(nm,'') || ' ' || coalesce(pack,'')), '(^|[^a-z])(sr|xr|er|cr|mr|dt|md|od|chewable|dispersible|rapid)([^a-z]|$)'))[2], 'plain')
  END
$$ LANGUAGE sql IMMUTABLE;
CREATE INDEX IF NOT EXISTS medicines_sub_key_idx ON medicines (med_sub_key(composition, pack_size, name)) WHERE composition IS NOT NULL;
