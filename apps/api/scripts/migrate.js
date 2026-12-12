// Applies db/migrations/*.sql once each, in order, using DATABASE_URL. Safe to run on every start.
// Shares the schema_migrations table with deploy/migrate.sh. LOAD_SEED=1 also loads the fictional demo catalogue (never on a real site).
const fs = require('fs'); const path = require('path'); const { Client } = require('pg');
(async () => {
  const dirs = [process.env.MIGRATIONS_DIR, path.join(__dirname, '../db/migrations'), path.join(__dirname, '../../../db/migrations')].filter(Boolean);
  const dir = dirs.find((d) => fs.existsSync(d)); if (!dir) { console.error('migrations folder not found'); process.exit(1); }
  const c = new Client({ connectionString: process.env.DATABASE_URL }); await c.connect();
  await c.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
    if ((await c.query('SELECT 1 FROM schema_migrations WHERE name=$1', [f])).rowCount) { console.log('skip', f); continue; }
    console.log('apply', f);
    try { await c.query('BEGIN'); await c.query(fs.readFileSync(path.join(dir, f), 'utf8')); await c.query('INSERT INTO schema_migrations (name) VALUES ($1)', [f]); await c.query('COMMIT'); }
    catch (e) { await c.query('ROLLBACK'); console.error('FAILED', f, e.message); process.exit(1); }
  }
  if (process.env.LOAD_SEED === '1') {
    if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_SEED !== '1') { console.error('Refusing to load demo data in production (set ALLOW_DEMO_SEED=1 only for a labelled demo site).'); process.exit(1); }
    const seed = path.join(dir, '../seeds/001_demo_data.sql');
    if ((await c.query("SELECT 1 FROM schema_migrations WHERE name='seed:001'")).rowCount === 0) { await c.query(fs.readFileSync(seed, 'utf8')); await c.query("INSERT INTO schema_migrations (name) VALUES ('seed:001')"); console.log('loaded demo data'); }
  }
  await c.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
