-- Up Migration
ALTER TABLE dentalv.patients
  ADD COLUMN status text NOT NULL DEFAULT 'active'
    CONSTRAINT patients_status_check CHECK (status IN ('active', 'inactive')),
  ADD COLUMN version integer NOT NULL DEFAULT 1
    CONSTRAINT patients_version_check CHECK (version >= 1),
  ADD CONSTRAINT patients_company_id_id_key UNIQUE (company_id, id);

CREATE TABLE dentalv.patient_changes (
  company_id uuid NOT NULL,
  patient_id uuid NOT NULL,
  site_id uuid NOT NULL,
  account_id uuid NOT NULL,
  action text NOT NULL,
  changed_fields text[] NOT NULL,
  version integer NOT NULL CONSTRAINT patient_changes_version_check CHECK (version > 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, patient_id, version),
  CONSTRAINT patient_changes_patient_company_fk
    FOREIGN KEY (company_id, patient_id) REFERENCES dentalv.patients (company_id, id),
  CONSTRAINT patient_changes_site_company_fk
    FOREIGN KEY (company_id, site_id) REFERENCES dentalv.sites (company_id, id),
  CONSTRAINT patient_changes_account_company_fk
    FOREIGN KEY (company_id, account_id) REFERENCES dentalv.memberships (company_id, account_id),
  CONSTRAINT patient_changes_action_fields_check CHECK (
    CASE action
      WHEN 'edit' THEN array_ndims(changed_fields) = 1 AND cardinality(changed_fields) > 0
        AND changed_fields <@ ARRAY['givenNames', 'firstLastName', 'secondLastName', 'birthDate', 'phone', 'email']
      WHEN 'inactivate' THEN changed_fields = ARRAY['status']
      ELSE false
    END
  )
);

-- Down Migration
DROP TABLE dentalv.patient_changes;

ALTER TABLE dentalv.patients
  DROP CONSTRAINT patients_company_id_id_key,
  DROP COLUMN version,
  DROP COLUMN status;
