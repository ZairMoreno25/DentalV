-- Up Migration
CREATE TABLE dentalv.account_credentials (
  account_id uuid PRIMARY KEY REFERENCES dentalv.accounts (id),
  password_hash text NOT NULL CHECK (btrim(password_hash) <> ''),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Down Migration
DROP TABLE dentalv.account_credentials;
