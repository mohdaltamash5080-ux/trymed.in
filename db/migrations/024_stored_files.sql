-- Uploaded documents (licences, prescriptions, delivery documents) now live in the database, because the web server's disk is wiped on every restart.
CREATE TABLE IF NOT EXISTS stored_files (
  key text PRIMARY KEY,
  data bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
