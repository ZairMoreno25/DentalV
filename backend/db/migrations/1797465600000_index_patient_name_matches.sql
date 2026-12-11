-- Up Migration
CREATE FUNCTION dentalv.normalize_patient_name(value text)
RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
RETURN btrim(regexp_replace(
  lower(regexp_replace(normalize(value, NFD), U&'[\0300-\036f]', '', 'g')),
  '[[:space:]]+', ' ', 'g'
));

CREATE INDEX patients_company_name_match_idx ON dentalv.patients (
  company_id,
  dentalv.normalize_patient_name(given_names),
  dentalv.normalize_patient_name(first_last_name)
);

-- Down Migration
DROP INDEX dentalv.patients_company_name_match_idx;
DROP FUNCTION dentalv.normalize_patient_name(text);
