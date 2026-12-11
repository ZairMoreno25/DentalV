-- Up Migration
CREATE TABLE dentalv.sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES dentalv.accounts (id),
  token_digest bytea NOT NULL UNIQUE CHECK (octet_length(token_digest) = 32),
  company_id uuid,
  site_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '8 hours'),
  revoked_at timestamptz,
  CHECK (expires_at > created_at),
  CHECK (revoked_at IS NULL OR revoked_at >= created_at),
  CONSTRAINT sessions_context_complete CHECK ((company_id IS NULL) = (site_id IS NULL)),
  CONSTRAINT sessions_context_membership_fk
    FOREIGN KEY (company_id, account_id) REFERENCES dentalv.memberships (company_id, account_id),
  CONSTRAINT sessions_context_site_company_fk
    FOREIGN KEY (company_id, site_id) REFERENCES dentalv.sites (company_id, id)
);

CREATE INDEX sessions_account_id_idx ON dentalv.sessions (account_id);

-- Down Migration
DROP TABLE dentalv.sessions;
