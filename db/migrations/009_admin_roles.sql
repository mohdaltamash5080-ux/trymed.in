-- Finer admin roles. Every admin has exactly one; non-admins have none.
ALTER TABLE users ADD COLUMN admin_role text CHECK (admin_role IN ('super_admin','verifier','finance','support'));
UPDATE users SET admin_role='super_admin' WHERE role='admin';
ALTER TABLE users ADD CONSTRAINT admin_role_matches_role CHECK ((role = 'admin') = (admin_role IS NOT NULL));
