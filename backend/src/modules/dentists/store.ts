import type { Pool, PoolClient } from 'pg'
import { withTransaction } from '../../db/pool.ts'
import type { DentistFields, DentistStatus } from './input.ts'

interface DentistSummary {
  id: string
  fullName: string
  specialty: string | null
  status: DentistStatus
  activeSites: { id: string; name: string }[]
}

interface DentistDetail extends DentistSummary {
  givenNames: string
  firstLastName: string
  secondLastName: string | null
  licenseNumber: string | null
  phone: string | null
  email: string | null
  accountId: string | null
  createdAt: Date
  siteAssignments: { siteId: string; siteName: string; siteActive: boolean; status: DentistStatus }[]
}

export interface DentistSearch {
  q?: string
  siteId?: string
  status: DentistStatus
  limit: number
  offset: number
}

const fullName = 'concat_ws(\' \', dentist.given_names, dentist.first_last_name, dentist.second_last_name)'
const normalizedName = `dentalv.normalize_patient_name(${fullName})`
const assignmentsWithSite = `
  FROM dentalv.dentist_site_assignments AS assignment
  JOIN dentalv.sites AS site ON (site.company_id, site.id) = (assignment.company_id, assignment.site_id)
  WHERE (assignment.company_id, assignment.dentist_id) = (dentist.company_id, dentist.id)
`
const summaryFields = `
  dentist.id, dentist.specialty, dentist.status, ${fullName} AS "fullName",
  COALESCE((
    SELECT jsonb_agg(jsonb_build_object('id', site.id, 'name', site.name) ORDER BY site.name, site.id)
    ${assignmentsWithSite}
    AND dentist.status = 'active' AND assignment.status = 'active' AND site.is_active
  ), '[]'::jsonb) AS "activeSites"
`
const updateColumns: Record<keyof DentistFields, string> = {
  givenNames: 'given_names', firstLastName: 'first_last_name', secondLastName: 'second_last_name',
  specialty: 'specialty', licenseNumber: 'license_number', phone: 'phone', email: 'email', status: 'status',
}

export async function searchDentists(pool: Pool, companyId: string, search: DentistSearch) {
  const { rows } = await pool.query<DentistSummary>(`
    SELECT ${summaryFields}
    FROM dentalv.dentists AS dentist
    WHERE dentist.company_id = $1 AND dentist.status = $2
      AND ($3::text IS NULL OR strpos(${normalizedName}, dentalv.normalize_patient_name($3)) > 0)
      AND ($4::uuid IS NULL OR EXISTS (
        SELECT 1 ${assignmentsWithSite}
        AND assignment.site_id = $4 AND assignment.status = 'active' AND site.is_active
      ))
    ORDER BY ${normalizedName}, dentist.id
    LIMIT $5 OFFSET $6
  `, [companyId, search.status, search.q ?? null, search.siteId ?? null, search.limit, search.offset])
  return rows
}

export async function findActiveDentistSummary(pool: Pool, companyId: string, dentistId: string) {
  const { rows: [dentist] } = await pool.query<DentistSummary>(`
    SELECT ${summaryFields} FROM dentalv.dentists AS dentist
    WHERE dentist.company_id = $1 AND dentist.id = $2 AND dentist.status = 'active'
  `, [companyId, dentistId])
  return dentist
}

export async function findDentistDetail(database: Pool | PoolClient, companyId: string, id: string, byAccount = false) {
  const column = byAccount ? 'account_id' : 'id'
  const { rows: [dentist] } = await database.query<DentistDetail>(`
    SELECT ${summaryFields}, dentist.given_names AS "givenNames", dentist.first_last_name AS "firstLastName",
      dentist.second_last_name AS "secondLastName", dentist.license_number AS "licenseNumber",
      dentist.phone, dentist.email, dentist.account_id AS "accountId", dentist.created_at AS "createdAt",
      COALESCE((
        SELECT jsonb_agg(jsonb_build_object('siteId', site.id, 'siteName', site.name,
                          'siteActive', site.is_active, 'status', assignment.status) ORDER BY site.name, site.id)
        ${assignmentsWithSite}
      ), '[]'::jsonb) AS "siteAssignments"
    FROM dentalv.dentists AS dentist
    WHERE dentist.company_id = $1 AND dentist.${column} = $2
  `, [companyId, id])
  return dentist
}

export async function findDentistSite(database: Pool | PoolClient, companyId: string, siteId: string, lock = false) {
  const { rows: [site] } = await database.query<{ is_active: boolean }>(`
    SELECT is_active FROM dentalv.sites WHERE company_id = $1 AND id = $2 ${lock ? 'FOR SHARE' : ''}
  `, [companyId, siteId])
  return site
}

export async function listDentistSites(pool: Pool, companyId: string) {
  const { rows } = await pool.query<{ id: string; name: string }>(`
    SELECT id, name FROM dentalv.sites WHERE company_id = $1 AND is_active ORDER BY name, id
  `, [companyId])
  return rows
}

export async function createDentist(pool: Pool, companyId: string, fields: DentistFields) {
  const { rows: [{ id }] } = await pool.query<{ id: string }>(`
    INSERT INTO dentalv.dentists (company_id, given_names, first_last_name, second_last_name, specialty, license_number, phone, email)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id
  `, [companyId, fields.givenNames, fields.firstLastName, fields.secondLastName, fields.specialty,
    fields.licenseNumber, fields.phone, fields.email])
  return findDentistDetail(pool, companyId, id)
}

export async function editDentist(pool: Pool, companyId: string, dentistId: string, fields: DentistFields) {
  const entries = Object.entries(fields) as [keyof DentistFields, string | null][]
  const updates = entries.map(([field], index) => `${updateColumns[field]} = $${index + 3}`)
  const { rowCount } = await pool.query(`
    UPDATE dentalv.dentists SET ${updates.join(', ')} WHERE company_id = $1 AND id = $2
  `, [companyId, dentistId, ...entries.map(([, value]) => value)])
  if (rowCount) return findDentistDetail(pool, companyId, dentistId)
}

async function lockDentist(client: PoolClient, companyId: string, dentistId: string) {
  const { rows: [dentist] } = await client.query<{ account_id: string | null }>(`
    SELECT account_id FROM dentalv.dentists WHERE company_id = $1 AND id = $2 FOR UPDATE
  `, [companyId, dentistId])
  return dentist
}

export async function linkDentistAccount(pool: Pool, companyId: string, dentistId: string, accountId: string) {
  return withTransaction(pool, async client => {
    const dentist = await lockDentist(client, companyId, dentistId)
    if (!dentist) return { problem: 'DENTIST_NOT_FOUND' } as const

    // Serialize competing links to the same account and changes to its membership and roles.
    const { rows: [member] } = await client.query<{ account_active: boolean; membership_active: boolean }>(`
      SELECT account.is_active AS account_active, membership.is_active AS membership_active
      FROM dentalv.memberships AS membership
      JOIN dentalv.accounts AS account ON account.id = membership.account_id
      WHERE membership.company_id = $1 AND membership.account_id = $2
      FOR UPDATE OF membership FOR SHARE OF account
    `, [companyId, accountId])
    if (!member) return { problem: 'ACCOUNT_NOT_FOUND' } as const
    if (dentist.account_id === accountId) return { dentist: await findDentistDetail(client, companyId, dentistId) }
    if (dentist.account_id !== null) return { problem: 'PROFILE_ALREADY_LINKED' } as const

    const { rows: [role] } = await client.query(`
      SELECT 1 FROM dentalv.membership_roles WHERE company_id = $1 AND account_id = $2 AND role_code = 'dentist'
    `, [companyId, accountId])
    if (!member.account_active || !member.membership_active || !role) return { problem: 'ACCOUNT_NOT_ELIGIBLE' } as const

    const { rows: [linked] } = await client.query(`
      SELECT id FROM dentalv.dentists WHERE company_id = $1 AND account_id = $2
    `, [companyId, accountId])
    if (linked) return { problem: 'ACCOUNT_ALREADY_LINKED' } as const

    await client.query('UPDATE dentalv.dentists SET account_id = $3 WHERE company_id = $1 AND id = $2', [companyId, dentistId, accountId])
    return { dentist: await findDentistDetail(client, companyId, dentistId) }
  })
}

export async function setDentistSite(pool: Pool, companyId: string, dentistId: string, siteId: string, status: DentistStatus) {
  return withTransaction(pool, async client => {
    if (!await lockDentist(client, companyId, dentistId)) return { problem: 'DENTIST_NOT_FOUND' } as const
    const site = await findDentistSite(client, companyId, siteId, true)
    if (!site) return { problem: 'SITE_NOT_FOUND' } as const

    if (status === 'active') {
      if (!site.is_active) return { problem: 'SITE_INACTIVE' } as const
      await client.query(`
        INSERT INTO dentalv.dentist_site_assignments (company_id, dentist_id, site_id)
        VALUES ($1, $2, $3)
        ON CONFLICT (company_id, dentist_id, site_id) DO UPDATE SET status = 'active'
        WHERE dentist_site_assignments.status = 'inactive'
      `, [companyId, dentistId, siteId])
    } else {
      const { rowCount } = await client.query(`
        UPDATE dentalv.dentist_site_assignments SET status = 'inactive'
        WHERE company_id = $1 AND dentist_id = $2 AND site_id = $3
      `, [companyId, dentistId, siteId])
      if (!rowCount) return { problem: 'ASSIGNMENT_NOT_FOUND' } as const
    }

    return { dentist: await findDentistDetail(client, companyId, dentistId) }
  })
}
