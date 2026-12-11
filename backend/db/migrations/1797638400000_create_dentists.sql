-- Up Migration
CREATE TABLE dentalv.dentists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES dentalv.companies (id),
  account_id uuid,
  given_names text NOT NULL CHECK (char_length(btrim(given_names)) BETWEEN 1 AND 120),
  first_last_name text NOT NULL CHECK (char_length(btrim(first_last_name)) BETWEEN 1 AND 120),
  second_last_name text CHECK (char_length(btrim(second_last_name)) BETWEEN 1 AND 120),
  specialty text CHECK (char_length(btrim(specialty)) BETWEEN 1 AND 120),
  license_number text CHECK (char_length(btrim(license_number)) BETWEEN 1 AND 40),
  phone text CHECK (phone ~ '^[+][0-9]{8,15}$'),
  email text CHECK (char_length(btrim(email)) BETWEEN 1 AND 254 AND email = btrim(email)),
  status text NOT NULL DEFAULT 'active' CONSTRAINT dentists_status_check CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT dentists_company_id_id_key UNIQUE (company_id, id),
  CONSTRAINT dentists_company_account_key UNIQUE (company_id, account_id),
  CONSTRAINT dentists_account_company_fk
    FOREIGN KEY (company_id, account_id) REFERENCES dentalv.memberships (company_id, account_id)
);

-- Down Migration
DROP TABLE dentalv.dentists;
