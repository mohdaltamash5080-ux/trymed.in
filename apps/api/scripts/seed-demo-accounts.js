// DEMO ONLY. Creates fictional test accounts with a shared, publicly documented password.
// Refuses to run in production. Never use these accounts or this password for real users.
require('dotenv/config');
const { Pool } = require('pg');
const argon2 = require('argon2');

if (process.env.NODE_ENV === 'production') { console.error('Refusing to seed demo accounts in production.'); process.exit(1); }
const PASSWORD = 'DemoPass#2026';

(async () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const hash = await argon2.hash(PASSWORD, { type: argon2.argon2id });
  const accounts = [
    ['demo-customer@trymed.test', 'Demo Customer', 'customer'],
    ['demo-owner@trymed.test', 'Demo Pharmacy Owner', 'pharmacy_owner'],
    ['demo-pharmacist@trymed.test', 'Demo Pharmacist', 'pharmacist'],
    ['demo-delivery@trymed.test', 'Demo Delivery Partner', 'delivery_partner'],
    ['demo-admin@trymed.test', 'Demo Administrator', 'admin', 'super_admin'],
    ['demo-verifier@trymed.test', 'Demo Verifier', 'admin', 'verifier'],
    ['demo-finance@trymed.test', 'Demo Finance Admin', 'admin', 'finance'],
    ['demo-support@trymed.test', 'Demo Support Admin', 'admin', 'support'],
  ];
  const ids = {};
  const adminIds = [];
  for (const [email, name, role, adminRole] of accounts) {
    const r = await pool.query(
      `INSERT INTO users (email, full_name, role, admin_role, password_hash, is_demo) VALUES ($1,$2,$3,$4,$5,true)
       ON CONFLICT (email) DO UPDATE SET password_hash=EXCLUDED.password_hash, role=EXCLUDED.role, admin_role=EXCLUDED.admin_role, deleted_at=NULL RETURNING id`, [email, name, role, adminRole ?? null, hash]);
    if (!ids[role]) ids[role] = r.rows[0].id;
    if (role === 'admin') adminIds.push(r.rows[0].id);
    await pool.query(`INSERT INTO customer_profiles (user_id) VALUES ($1) ON CONFLICT DO NOTHING`, [r.rows[0].id]);
  }
  const ph = await pool.query(`SELECT id FROM pharmacies WHERE name='Demo Pharmacy - Jamia Nagar'`);
  if (ph.rowCount) {
    const pid = ph.rows[0].id;
    await pool.query(`UPDATE pharmacies SET owner_user_id=$2, owner_name='Demo Pharmacy Owner' WHERE id=$1`, [pid, ids.pharmacy_owner]);
    await pool.query(`INSERT INTO pharmacy_staff (pharmacy_id, user_id, staff_role) VALUES ($1,$2,'owner'),($1,$3,'pharmacist') ON CONFLICT DO NOTHING`, [pid, ids.pharmacy_owner, ids.pharmacist]);
    await pool.query(`INSERT INTO pharmacists (pharmacy_id, user_id, name, registration_number) VALUES ($1,$2,'Demo Pharmacist','DEMO-REG-0001') ON CONFLICT DO NOTHING`, [pid, ids.pharmacist]);
  }
  await pool.query(`INSERT INTO delivery_partners (user_id, full_name, vehicle_type, service_pincode, status, is_demo) VALUES ($1,'Demo Delivery Partner','bike','110025','approved',true) ON CONFLICT (user_id) DO NOTHING`, [ids.delivery_partner]);
  // Dev-only: a fixed TOTP secret for the demo admin so tests and demos can pass MFA. Never used in production (script refuses).
  {
    const { createCipheriv, randomBytes } = require('crypto');
    const iv = randomBytes(12); const c = createCipheriv('aes-256-gcm', Buffer.from(process.env.DATA_ENCRYPTION_KEY, 'hex'), iv);
    const enc = Buffer.concat([c.update('JBSWY3DPEHPK3PXP', 'utf8'), c.final()]);
    const blob = [iv, c.getAuthTag(), enc].map((b) => b.toString('base64')).join('.');
    for (const id of adminIds) await pool.query(`INSERT INTO admin_mfa (user_id, secret_enc, enabled_at) VALUES ($1,$2,now()) ON CONFLICT (user_id) DO UPDATE SET secret_enc=EXCLUDED.secret_enc, enabled_at=COALESCE(admin_mfa.enabled_at, now()), failed_attempts=0, locked_until=NULL`, [id, blob]);
  }
  console.log('Demo accounts ready. Password for all:', PASSWORD);
  accounts.forEach((a) => console.log(' ', a[0], `(${a[2]})`));
  await pool.end();
})().catch((e) => { console.error(e); process.exit(1); });
