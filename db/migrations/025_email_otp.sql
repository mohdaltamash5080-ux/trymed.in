-- Email sign-in codes. The code itself is sent and checked by MojoAuth; we only remember which email each MojoAuth session (state_id) was started for,
-- so the email cannot be swapped when the code is checked, and count attempts.
CREATE TABLE IF NOT EXISTS email_otp_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  state_id text,
  code_hash text,               -- demo mode only (no email is sent); NULL otherwise
  attempts int NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  verified_at timestamptz,      -- the code was right but a new account still needs a name
  ticket_hash text,             -- proof, given only to the person who entered the right code, that lets them finish creating the account
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS email_otp_email_idx ON email_otp_challenges (email, created_at DESC);

ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at timestamptz;
