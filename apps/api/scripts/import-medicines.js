// Loads the medicine name list (db/data/indian_medicine_data.csv.gz, MIT-licensed, see db/data/README.md) into the catalogue.
// Safe to repeat: rows already imported are skipped. Uses DATABASE_URL. Takes a minute or two for ~250,000 rows.
// Safety rules applied to every imported row (the dataset has no prescription information):
//  - requires_prescription = true, so nothing imported can be bought without a verified prescription;
//  - injections, vials, ampoules, insulin and vaccines are marked cold-chain, which this platform cannot deliver yet;
//  - discontinued medicines and duplicate name + pack rows are skipped.
const fs = require('fs'); const path = require('path'); const zlib = require('zlib'); const { Client } = require('pg'); const { parse } = require('csv-parse');
const SOURCE = 'indian-medicine-dataset';
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const names = (c) => clean(c).replace(/\s*\([^)]*\)/g, '').trim();
const strengths = (c) => [...clean(c).matchAll(/\(([^)]*)\)/g)].map((m) => m[1].trim()).join(', ');

(async () => {
  const file = [process.env.MEDICINE_DATA_FILE, path.join(__dirname, '../db/data/indian_medicine_data.csv.gz'), path.join(__dirname, '../../../db/data/indian_medicine_data.csv.gz')].filter(Boolean).find((f) => fs.existsSync(f));
  if (!file) { console.error('medicine data file not found'); process.exit(1); }
  const c = new Client({ connectionString: process.env.DATABASE_URL }); await c.connect();
  const cat = (await c.query(`SELECT id FROM medicine_categories WHERE slug='prescription-medicines'`)).rows[0]?.id ?? null;
  const seen = new Set(); let batch = []; let read = 0, skipped = 0, added = 0;
  const flush = async () => {
    if (!batch.length) return; const b = batch; batch = [];
    const col = (i) => b.map((r) => r[i]);
    const res = await c.query(
      `INSERT INTO medicines (category_id, name, generic_name, manufacturer, composition, strength, pack_size, requires_prescription, requires_cold_chain, is_demo, source, source_id, reference_price_paise)
       SELECT $1, n, g, m, comp, s, p, true, cold, false, $2, sid, ref FROM unnest($3::text[], $4::text[], $5::text[], $6::text[], $7::text[], $8::text[], $9::boolean[], $10::text[], $11::int[]) AS t(n, g, m, comp, s, p, cold, sid, ref)
       ON CONFLICT (source, source_id) WHERE source IS NOT NULL DO NOTHING`,
      [cat, SOURCE, col(0), col(1), col(2), col(3), col(4), col(5), col(6), col(7), col(8)]);
    added += res.rowCount;
  };
  const parser = fs.createReadStream(file).pipe(zlib.createGunzip()).pipe(parse({ columns: true, bom: true, skip_empty_lines: true, relax_column_count: true }));
  for await (const r of parser) {
    read++;
    const name = clean(r.name);
    if (!name || String(r.Is_discontinued).toUpperCase() === 'TRUE') { skipped++; continue; }
    const pack = clean(r.pack_size_label); const key = (name + '|' + pack).toLowerCase();
    if (seen.has(key)) { skipped++; continue; } seen.add(key);
    const c1 = clean(r.short_composition1), c2 = clean(r.short_composition2);
    const comp = [c1, c2].filter(Boolean).join(' + ');
    const price = Math.round(Number(r['price(₹)']) * 100);
    const cold = /injection|vial|ampoule|insulin|vaccine|cartridge|pen\b/i.test(name + ' ' + pack);
    batch.push([name, [names(c1), names(c2)].filter(Boolean).join(' + ') || null, clean(r.manufacturer_name) || null, comp || null, [strengths(c1), strengths(c2)].filter(Boolean).join(' + ') || null, pack || null, cold, clean(r.id), Number.isFinite(price) && price > 0 ? price : null]);
    if (batch.length >= 2000) { await flush(); if (read % 20000 < 2000) console.log(`...${read} read, ${added} added`); }
  }
  await flush();
  console.log(`Medicine list import done: ${read} rows read, ${added} added, ${skipped} skipped (discontinued or duplicate), ${read - skipped - added} already present.`);
  await c.end();
})().catch((e) => { console.error('Medicine import failed:', e.message); process.exit(1); });
