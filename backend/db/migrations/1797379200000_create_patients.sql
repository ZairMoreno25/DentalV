-- Up Migration
CREATE TABLE dentalv.patients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  registration_site_id uuid NOT NULL,
  created_by_account_id uuid NOT NULL,
  given_names text NOT NULL CHECK (char_length(btrim(given_names)) BETWEEN 1 AND 120),
  first_last_name text NOT NULL CHECK (char_length(btrim(first_last_name)) BETWEEN 1 AND 120),
  second_last_name text CHECK (char_length(btrim(second_last_name)) BETWEEN 1 AND 120),
  birth_date date,
  phone text CHECK (phone ~ '^[+][0-9]{8,15}$'),
  email text CHECK (char_length(btrim(email)) BETWEEN 1 AND 254 AND email = btrim(email)),
  created_at timestamptz NOT NULL DEFAULT now(),
  duplicate_confirmed_at timestamptz CHECK (duplicate_confirmed_at >= created_at),
  CONSTRAINT patients_registration_site_company_fk
    FOREIGN KEY (company_id, registration_site_id) REFERENCES dentalv.sites (company_id, id),
  CONSTRAINT patients_creator_company_fk
    FOREIGN KEY (company_id, created_by_account_id) REFERENCES dentalv.memberships (company_id, account_id)
);

CREATE INDEX patients_company_id_idx ON dentalv.patients (company_id);

-- Down Migration
DROP TABLE dentalv.patients;
