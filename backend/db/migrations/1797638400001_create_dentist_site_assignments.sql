-- Up Migration
CREATE TABLE dentalv.dentist_site_assignments (
  company_id uuid NOT NULL,
  dentist_id uuid NOT NULL,
  site_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'active'
    CONSTRAINT dentist_site_assignments_status_check CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, dentist_id, site_id),
  CONSTRAINT dentist_site_assignments_dentist_company_fk
    FOREIGN KEY (company_id, dentist_id) REFERENCES dentalv.dentists (company_id, id),
  CONSTRAINT dentist_site_assignments_site_company_fk
    FOREIGN KEY (company_id, site_id) REFERENCES dentalv.sites (company_id, id)
);

CREATE INDEX dentist_site_assignments_company_site_idx ON dentalv.dentist_site_assignments (company_id, site_id);

-- Down Migration
DROP TABLE dentalv.dentist_site_assignments;
