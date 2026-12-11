import type { Pool, PoolClient } from 'pg'
import { patientIdPattern, type PatientField, type PatientFields } from './input.ts'

interface PatientContext {
  companyId: string
  siteId: string
  accountId: string
}

export type PatientStatus = 'active' | 'inactive'

interface PatientSummary {
  id: string
  fullName: string
  registrationSite: { id: string; name: string }
  status: PatientStatus
}

interface PatientDetail extends PatientSummary, PatientFields {
  createdAt: Date
  version: number
}

type PatientChange = { action: 'edit'; fields: PatientFields; changedFields: PatientField[] } | { action: 'inactivate' }

const fullNameSql = "concat_ws(' ', patient.given_names, patient.first_last_name, patient.second_last_name)"
const summaryFields = `
  patient.id, patient.status, ${fullNameSql} AS "fullName",
  jsonb_build_object('id', site.id, 'name', site.name) AS "registrationSite"
`
const patientWithSite = `
  FROM dentalv.patients AS patient
  JOIN dentalv.sites AS site ON site.company_id = patient.company_id AND site.id = patient.registration_site_id
  WHERE patient.company_id = $1
`

export async function findPatient(database: Pool | PoolClient, companyId: string, patientId: string, lock = false) {
  const { rows: [patient] } = await database.query<PatientDetail>(`
    SELECT ${summaryFields}, patient.given_names AS "givenNames", patient.first_last_name AS "firstLastName",
      patient.second_last_name AS "secondLastName", to_char(patient.birth_date, 'YYYY-MM-DD') AS "birthDate",
      patient.phone, patient.email, patient.created_at AS "createdAt", patient.version
    ${patientWithSite} AND patient.id = $2 ${lock ? 'FOR UPDATE OF patient' : ''}
  `, [companyId, patientId])
  return patient
}

export async function searchPatients(pool: Pool, companyId: string, term: string, limit: number, offset: number, status: PatientStatus) {
  const normalizedName = `dentalv.normalize_patient_name(${fullNameSql})`
  const matches = patientIdPattern.test(term)
    ? 'patient.id = $2::uuid'
    : `strpos(${normalizedName}, NULLIF(dentalv.normalize_patient_name($2), '')) > 0`

  const { rows } = await pool.query<PatientSummary>(`
    SELECT ${summaryFields}
    ${patientWithSite} AND ${matches} AND patient.status = $5
    ORDER BY ${normalizedName}, patient.id
    LIMIT $3 OFFSET $4
  `, [companyId, term, limit, offset, status])
  return rows
}

export async function lockPatientName(client: PoolClient, companyId: string, input: Pick<PatientFields, 'givenNames' | 'firstLastName'>) {
  // Use the same key even when a request omits the date of birth.
  await client.query(`
    SELECT pg_advisory_xact_lock(hashtextextended(jsonb_build_array(
      'patient-registration', $1::uuid, dentalv.normalize_patient_name($2), dentalv.normalize_patient_name($3)
    )::text, 0))
  `, [companyId, input.givenNames, input.firstLastName])
}

export async function findPossibleDuplicates(client: PoolClient, companyId: string, input: PatientFields, excludedPatientId: string | null = null) {
  const { rows } = await client.query<PatientSummary>(`
    SELECT ${summaryFields}
    ${patientWithSite}
      AND dentalv.normalize_patient_name(patient.given_names) = dentalv.normalize_patient_name($2)
      AND dentalv.normalize_patient_name(patient.first_last_name) = dentalv.normalize_patient_name($3)
      AND (patient.birth_date IS NULL OR $4::date IS NULL OR patient.birth_date = $4)
      AND ($5::uuid IS NULL OR patient.id <> $5)
    ORDER BY patient.created_at, patient.id
  `, [companyId, input.givenNames, input.firstLastName, input.birthDate, excludedPatientId])
  return rows
}

export async function insertPatient(client: PoolClient, context: PatientContext, input: PatientFields, confirmed: boolean) {
  const { rows: [patient] } = await client.query<{ id: string }>(`
    INSERT INTO dentalv.patients (
      company_id, registration_site_id, created_by_account_id,
      given_names, first_last_name, second_last_name, birth_date, phone, email, duplicate_confirmed_at
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, CASE WHEN $10 THEN now() END)
    RETURNING id
  `, [
    context.companyId, context.siteId, context.accountId, input.givenNames, input.firstLastName,
    input.secondLastName, input.birthDate, input.phone, input.email, confirmed,
  ])
  return findPatient(client, context.companyId, patient.id)
}

export async function applyPatientChange(client: PoolClient, context: PatientContext, patientId: string, change: PatientChange) {
  const { companyId, siteId, accountId } = context
  const { rows: [updated] } = change.action === 'edit'
    ? await client.query<{ version: number }>(`
        UPDATE dentalv.patients
        SET given_names = $3, first_last_name = $4, second_last_name = $5, birth_date = $6,
            phone = $7, email = $8, version = version + 1
        WHERE company_id = $1 AND id = $2
        RETURNING version
      `, [companyId, patientId, change.fields.givenNames, change.fields.firstLastName,
        change.fields.secondLastName, change.fields.birthDate, change.fields.phone, change.fields.email])
    : await client.query<{ version: number }>(`
        UPDATE dentalv.patients SET status = 'inactive', version = version + 1
        WHERE company_id = $1 AND id = $2
        RETURNING version
      `, [companyId, patientId])

  await client.query(`
    INSERT INTO dentalv.patient_changes (company_id, patient_id, site_id, account_id, action, changed_fields, version)
    VALUES ($1, $2, $3, $4, $5, $6, $7)
  `, [companyId, patientId, siteId, accountId, change.action,
    change.action === 'edit' ? change.changedFields : ['status'], updated.version])
  return findPatient(client, companyId, patientId)
}
