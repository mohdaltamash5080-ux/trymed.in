/** Must match the expression of the medicines_search_trgm index exactly, or Postgres will not use it. */
export const SEARCH_EXPR = `lower(m.name || ' ' || coalesce(m.generic_name, '') || ' ' || coalesce(m.strength, '') || ' ' || coalesce(m.brand, '') || ' ' || coalesce(m.manufacturer, ''))`;

/** Words of a search, lower-cased and made safe to use inside an ILIKE pattern. At most 5 words, so a long paste cannot build a huge query. */
export function searchTokens(q: string): string[] {
  return q.toLowerCase().replace(/[%_\\]/g, ' ').split(/\s+/).map((t) => t.trim()).filter(Boolean).slice(0, 5);
}

/** `WHERE` conditions that require every word to appear somewhere in the medicine's details. Parameters start at $first. */
export function tokenConditions(tokens: string[], first: number) {
  return { sql: tokens.map((_, i) => `${SEARCH_EXPR} LIKE $${first + i}`).join(' AND ') || 'true', params: tokens.map((t) => `%${t}%`) };
}
