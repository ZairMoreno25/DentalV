-- Up Migration
CREATE TABLE dentalv.accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL CHECK (btrim(email) <> '' AND email = btrim(email)),
  name text NOT NULL CHECK (btrim(name) <> ''),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX accounts_email_key ON dentalv.accounts (lower(email));

CREATE TABLE dentalv.roles (
  code text PRIMARY KEY CHECK (btrim(code) <> '' AND code = btrim(code)),
  name text NOT NULL CHECK (btrim(name) <> '')
);

INSERT INTO dentalv.roles (code, name) VALUES
  ('administrator', 'Administración'),
  ('dentist', 'Odontología'),
  ('receptionist', 'Recepción');

CREATE TABLE dentalv.memberships (
  company_id uuid NOT NULL REFERENCES dentalv.companies (id),
  account_id uuid NOT NULL REFERENCES dentalv.accounts (id),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, account_id)
);

CREATE INDEX memberships_account_id_idx ON dentalv.memberships (account_id);

CREATE TABLE dentalv.membership_roles (
  company_id uuid NOT NULL,
  account_id uuid NOT NULL,
  role_code text NOT NULL REFERENCES dentalv.roles (code),
  PRIMARY KEY (company_id, account_id, role_code),
  CONSTRAINT membership_roles_membership_fk
    FOREIGN KEY (company_id, account_id) REFERENCES dentalv.memberships (company_id, account_id)
);

CREATE TABLE dentalv.site_assignments (
  company_id uuid NOT NULL,
  account_id uuid NOT NULL,
  site_id uuid NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, account_id, site_id),
  CONSTRAINT site_assignments_membership_fk
    FOREIGN KEY (company_id, account_id) REFERENCES dentalv.memberships (company_id, account_id),
  CONSTRAINT site_assignments_site_company_fk
    FOREIGN KEY (company_id, site_id) REFERENCES dentalv.sites (company_id, id)
);

CREATE INDEX site_assignments_site_idx ON dentalv.site_assignments (company_id, site_id);

-- Down Migration
DROP TABLE dentalv.site_assignments;
DROP TABLE dentalv.membership_roles;
DROP TABLE dentalv.memberships;
DROP TABLE dentalv.roles;
DROP TABLE dentalv.accounts;
