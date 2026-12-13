// Creates the first super admin. Usage: ADMIN_EMAIL=you@example.com ADMIN_NAME="Your Name" ADMIN_PASSWORD='12+ chars' node scripts/create-admin.js
// MFA is enrolled at first sign-in (mandatory for admins). Safe to run in production.
require('dotenv/config');
const { Pool } = require('pg'); const argon2 = require('argon2');
const { ADMIN_EMAIL: email, ADMIN_NAME: name, ADMIN_PASSWORD: pw } = process.env;
if (!email || !name || !pw || pw.length < 12) { console.error('Set ADMIN_EMAIL, ADMIN_NAME and ADMIN_PASSWORD (at least 12 characters).'); process.exit(1); }
(async () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  if (process.env.ADMIN_ONLY_IF_NONE === '1') {
    const a = await pool.query(`SELECT 1 FROM users WHERE role='admin' AND admin_role='super_admin' AND deleted_at IS NULL LIMIT 1`);
    if (a.rowCount) { console.log('A super admin already exists; recovery skipped. Remove CREATE_ADMIN from the environment settings.'); await pool.end(); return; }
  }
  const hash = await argon2.hash(pw, { type: argon2.argon2id });
  const r = await pool.query(`INSERT INTO users (email, full_name, role, admin_role, password_hash) VALUES (lower($1),$2,'admin','super_admin',$3)
    ON CONFLICT (email) DO NOTHING RETURNING id`, [email, name, hash]);
  console.log(r.rowCount ? `Super admin created for ${email}. Sign in at /login, then set up your authenticator app.` : `An account with ${email} already exists; nothing changed.`);
  await pool.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
