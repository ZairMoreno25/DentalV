import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import type { Pool } from 'pg'
import { loadLocalDatabaseConfig } from '../../src/db/config.ts'
import { createDatabasePool } from '../../src/db/pool.ts'

const run = promisify(execFile)
const seedScript = fileURLToPath(new URL('../../scripts/seed.ts', import.meta.url))
const companyCodes = ['demo-norte-centro', 'demo-sur']
const expectedAccess = [
  ['administracion.sur@dentalv.test', 'demo-sur', 'administrator', null],
  ['administracion@dentalv.test', 'demo-norte-centro', 'administrator', null],
  ['odontologia.norte@dentalv.test', 'demo-norte-centro', 'dentist', 'norte'],
  ['recepcion.centro@dentalv.test', 'demo-norte-centro', 'receptionist', 'centro'],
  ['recepcion.norte@dentalv.test', 'demo-norte-centro', 'receptionist', 'norte'],
  ['recepcion.sur@dentalv.test', 'demo-sur', 'receptionist', 'sur'],
]

async function readDemoData(pool: Pool) {
  const { rows: companies } = await pool.query(`
    SELECT id, code, name FROM dentalv.companies
    WHERE code = ANY($1) ORDER BY code
  `, [companyCodes])
  const { rows: sites } = await pool.query(`
    SELECT site.id, company.code AS company_code, site.code, site.name
    FROM dentalv.sites AS site
    JOIN dentalv.companies AS company ON company.id = site.company_id
    WHERE company.code = ANY($1) AND site.code IN ('norte', 'centro', 'sur')
    ORDER BY company.code, site.code
  `, [companyCodes])
  const { rows: access } = await pool.query(`
    SELECT account.id AS account_id, lower(account.email) AS email,
           company.code AS company_code, company_role.role_code, site.code AS site_code
    FROM dentalv.memberships AS membership
    JOIN dentalv.companies AS company ON company.id = membership.company_id
    JOIN dentalv.accounts AS account ON account.id = membership.account_id
    JOIN dentalv.membership_roles AS company_role USING (company_id, account_id)
    LEFT JOIN dentalv.site_assignments AS assignment USING (company_id, account_id)
    LEFT JOIN dentalv.sites AS site ON site.id = assignment.site_id
    WHERE lower(account.email) = ANY($1)
    ORDER BY lower(account.email) COLLATE "C", company.code, company_role.role_code, site.code
  `, [expectedAccess.map(([email]) => email)])

  return { companies, sites, access }
}

test('la carga ficticia conserva los identificadores y accesos al repetirse', async (t) => {
  const { connectionString } = loadLocalDatabaseConfig(process.env, 'test')
  const pool = createDatabasePool(connectionString)
  t.after(() => pool.end())

  await run(process.execPath, [seedScript, 'test'])
  const first = await readDemoData(pool)

  assert.deepEqual(first.companies.map(({ code }) => code), companyCodes)
  assert.deepEqual(first.sites.map(({ company_code, code }) => [company_code, code]), [
    ['demo-norte-centro', 'centro'], ['demo-norte-centro', 'norte'], ['demo-sur', 'sur'],
  ])
  assert.deepEqual(first.access.map(({ email, company_code, role_code, site_code }) => (
    [email, company_code, role_code, site_code]
  )), expectedAccess)
  assert.equal(new Set(first.access.map(({ account_id }) => account_id)).size, expectedAccess.length)

  await run(process.execPath, [seedScript, 'test'])
  assert.deepEqual(await readDemoData(pool), first)
})
