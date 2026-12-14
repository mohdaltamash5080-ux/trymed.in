import { Injectable, NotFoundException } from '@nestjs/common';
import { DbService } from '../db/db.service';

export interface SearchParams {
  q?: string;
  category?: string;
  lat?: number;
  lng?: number;
  prescription?: 'required' | 'not_required';
  minPrice?: number; // rupees
  maxPrice?: number;
  pharmacyId?: string;
  limit?: number;
}

const SCOPE = `
  pharmacy_inventory i
  JOIN pharmacies p ON p.id = i.pharmacy_id
  WHERE $3::text IS NULL AND p.verification_status = 'approved' AND p.accepting_orders
    AND i.is_available AND (i.quantity - i.reserved_quantity) > 0
    AND ($1::float8 IS NULL OR ST_DWithin(p.location, ST_SetSRID(ST_MakePoint($2,$1),4326)::geography, p.delivery_radius_m))`;

@Injectable()
export class MedicinesService {
  constructor(private readonly db: DbService) {}

  categories() {
    return this.db.query(`SELECT id, slug, name, image_url AS "imageUrl" FROM medicine_categories ORDER BY sort_order`);
  }

  /** Real inventory only: results exist only where a verified pharmacy has in-stock units. */
  async search(p: SearchParams) {
    const q = (p.q ?? '').trim().slice(0, 80);
    const rows = await this.db.query(
      `SELECT m.id, m.name, m.brand, m.generic_name AS "genericName", m.manufacturer, m.composition,
              m.strength, m.pack_size AS "packSize", m.requires_prescription AS "requiresPrescription",
              m.image_url AS "imageUrl", c.slug AS "categorySlug", c.name AS "categoryName", m.is_demo AS "isDemo",
              MIN(i.selling_price_paise) AS "minPricePaise", MAX(i.mrp_paise) AS "mrpPaise",
              COUNT(DISTINCT i.pharmacy_id)::int AS "pharmacyCount",
              (array_agg(i.pharmacy_id ORDER BY i.selling_price_paise))[1] AS "bestPharmacyId",
              (array_agg(i.pharmacy_name ORDER BY i.selling_price_paise))[1] AS "bestPharmacyName",
              GREATEST(similarity(m.name, $4), similarity(COALESCE(m.generic_name,''), $4), similarity(COALESCE(m.composition,''), $4)) AS score
         FROM medicines m
         LEFT JOIN medicine_categories c ON c.id = m.category_id
         JOIN LATERAL (SELECT i.*, p.name AS pharmacy_name FROM ${SCOPE} AND i.medicine_id = m.id AND ($10::uuid IS NULL OR i.pharmacy_id = $10)) i ON true
        WHERE ($4 = '' OR m.name ILIKE '%'||$4||'%' OR m.generic_name ILIKE '%'||$4||'%'
               OR m.composition ILIKE '%'||$4||'%' OR m.manufacturer ILIKE '%'||$4||'%' OR m.brand ILIKE '%'||$4||'%'
               OR c.name ILIKE '%'||$4||'%'
               OR (length($4) >= 3 AND (m.name % $4 OR m.generic_name % $4)))
          AND m.is_active AND ($5::text IS NULL OR c.slug = $5)
          AND ($6::text IS NULL OR ($6 = 'required' AND m.requires_prescription) OR ($6 = 'not_required' AND NOT m.requires_prescription))
        GROUP BY m.id, c.slug, c.name
       HAVING ($7::int IS NULL OR MIN(i.selling_price_paise) >= $7 * 100)
          AND ($8::int IS NULL OR MIN(i.selling_price_paise) <= $8 * 100)
        ORDER BY score DESC, m.name
        LIMIT $9`,
      [p.lat ?? null, p.lng ?? null, null, q, p.category ?? null, p.prescription ?? null, p.minPrice ?? null, p.maxPrice ?? null, Math.min(p.limit ?? 24, 60), p.pharmacyId ?? null],
    );
    return rows.map(({ score, ...r }) => r);
  }

  async suggest(q: string, lat?: number, lng?: number) {
    const term = q.trim().slice(0, 40);
    if (term.length < 2) return [];
    const rows = await this.db.query(
      `SELECT DISTINCT m.name FROM medicines m
         JOIN LATERAL (SELECT 1 FROM ${SCOPE} AND i.medicine_id = m.id LIMIT 1) x ON true
        WHERE m.is_active AND (m.name ILIKE $4||'%' OR m.generic_name ILIKE $4||'%' OR (length($4) >= 3 AND m.name % $4))
        ORDER BY m.name LIMIT 8`,
      [lat ?? null, lng ?? null, null, term],
    );
    return rows.map((r) => r.name);
  }

  async detail(id: string, lat?: number, lng?: number) {
    const med = await this.db.one(
      `SELECT m.id, m.name, m.brand, m.generic_name AS "genericName", m.manufacturer, m.composition, m.strength,
              m.pack_size AS "packSize", m.requires_prescription AS "requiresPrescription", m.storage,
              m.image_url AS "imageUrl", m.is_demo AS "isDemo", c.name AS "categoryName"
         FROM medicines m LEFT JOIN medicine_categories c ON c.id = m.category_id WHERE m.id = $1 AND m.is_active`,
      [id],
    );
    if (!med) throw new NotFoundException('Medicine not found');
    const offers = await this.db.query(
      `SELECT p.id AS "pharmacyId", p.name AS "pharmacyName", i.mrp_paise AS "mrpPaise",
              i.selling_price_paise AS "sellingPricePaise", (i.quantity - i.reserved_quantity) AS "available"
         FROM ${SCOPE} AND i.medicine_id = $4
        ORDER BY i.selling_price_paise ASC`,
      [lat ?? null, lng ?? null, null, id],
    );
    return { ...med, offers, alternatives: await this.alternatives(id, lat, lng) };
  }

  /**
   * Other products with exactly the same ingredients, strengths, dose form and release type (see med_sub_key), in stock at a
   * pharmacy that delivers to the customer. Cheapest first. Nothing is guessed: no composition or form on record means no match.
   * A prescription medicine's alternative is a prescription medicine too, and still needs its own prescription check.
   */
  async alternatives(id: string, lat?: number, lng?: number) {
    return this.db.query(
      `SELECT m.id, m.name, m.manufacturer, m.strength, m.pack_size AS "packSize", m.requires_prescription AS "requiresPrescription",
              MIN(i.selling_price_paise) AS "minPricePaise", MAX(i.mrp_paise) AS "mrpPaise", COUNT(DISTINCT i.pharmacy_id)::int AS "pharmacyCount"
         FROM medicines me
         JOIN medicines m ON med_sub_key(m.composition, m.pack_size, m.name) = med_sub_key(me.composition, me.pack_size, me.name) AND m.id <> me.id AND m.is_active
         JOIN LATERAL (SELECT i.* FROM ${SCOPE} AND i.medicine_id = m.id) i ON true
        WHERE me.id = $4 AND med_sub_key(me.composition, me.pack_size, me.name) IS NOT NULL
        GROUP BY m.id ORDER BY MIN(i.selling_price_paise) ASC, m.name LIMIT 6`,
      [lat ?? null, lng ?? null, null, id],
    );
  }
}
