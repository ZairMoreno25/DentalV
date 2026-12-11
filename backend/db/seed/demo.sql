INSERT INTO dentalv.companies (code, name) VALUES
  ('demo-norte-centro', 'Dental Demo Norte y Centro'),
  ('demo-sur', 'Dental Demo Sur')
ON CONFLICT (code) DO NOTHING;

INSERT INTO dentalv.sites (company_id, code, name)
SELECT company.id, fixture.site_code, fixture.site_name
FROM (VALUES
  ('demo-norte-centro', 'norte', 'Norte'),
  ('demo-norte-centro', 'centro', 'Centro'),
  ('demo-sur', 'sur', 'Sur')
) AS fixture(company_code, site_code, site_name)
JOIN dentalv.companies AS company ON company.code = fixture.company_code
ON CONFLICT (company_id, code) DO NOTHING;

CREATE TEMP TABLE demo_accounts (
  email text PRIMARY KEY,
  name text NOT NULL,
  company_code text NOT NULL,
  role_code text NOT NULL,
  site_code text
) ON COMMIT DROP;

INSERT INTO demo_accounts (email, name, company_code, role_code, site_code) VALUES
  ('recepcion.norte@dentalv.test', 'Recepción Norte', 'demo-norte-centro', 'receptionist', 'norte'),
  ('recepcion.centro@dentalv.test', 'Recepción Centro', 'demo-norte-centro', 'receptionist', 'centro'),
  ('administracion@dentalv.test', 'Administración Demo', 'demo-norte-centro', 'administrator', NULL),
  ('odontologia.norte@dentalv.test', 'Odontología Norte', 'demo-norte-centro', 'dentist', 'norte'),
  ('recepcion.sur@dentalv.test', 'Recepción Sur', 'demo-sur', 'receptionist', 'sur'),
  ('administracion.sur@dentalv.test', 'Administración Sur', 'demo-sur', 'administrator', NULL);

INSERT INTO dentalv.accounts (email, name)
SELECT email, name FROM demo_accounts
ON CONFLICT (lower(email)) DO NOTHING;

INSERT INTO dentalv.memberships (company_id, account_id)
SELECT company.id, account.id
FROM demo_accounts AS fixture
JOIN dentalv.companies AS company ON company.code = fixture.company_code
JOIN dentalv.accounts AS account ON lower(account.email) = fixture.email
ON CONFLICT (company_id, account_id) DO NOTHING;

INSERT INTO dentalv.membership_roles (company_id, account_id, role_code)
SELECT company.id, account.id, fixture.role_code
FROM demo_accounts AS fixture
JOIN dentalv.companies AS company ON company.code = fixture.company_code
JOIN dentalv.accounts AS account ON lower(account.email) = fixture.email
ON CONFLICT (company_id, account_id, role_code) DO NOTHING;

INSERT INTO dentalv.site_assignments (company_id, account_id, site_id)
SELECT company.id, account.id, site.id
FROM demo_accounts AS fixture
JOIN dentalv.companies AS company ON company.code = fixture.company_code
JOIN dentalv.accounts AS account ON lower(account.email) = fixture.email
JOIN dentalv.sites AS site ON site.company_id = company.id AND site.code = fixture.site_code
ON CONFLICT (company_id, account_id, site_id) DO NOTHING;
