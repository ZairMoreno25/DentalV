import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { loadLocalDatabaseConfig } from '../../src/db/config.ts'
import { createDatabasePool } from '../../src/db/pool.ts'

test('los perfiles de dentistas y sus asignaciones exigen vínculos dentro de la empresa', async (t) => {
  const { connectionString } = loadLocalDatabaseConfig(process.env, 'test')
  const pool = createDatabasePool(connectionString)
  t.after(() => pool.end())
  const client = await pool.connect()

  try {
    await client.query('BEGIN')
    const company = randomUUID()
    const otherCompany = randomUUID()
    const north = randomUUID()
    const center = randomUUID()
    const south = randomUUID()
    const account = randomUUID()
    const southAccount = randomUUID()

    await client.query(`
      INSERT INTO dentalv.companies (id, code, name)
      VALUES ($1::uuid, $1::uuid::text, 'Empresa A'), ($2::uuid, $2::uuid::text, 'Empresa B')
    `, [company, otherCompany])
    await client.query(`
      INSERT INTO dentalv.sites (id, company_id, code, name)
      VALUES ($1, $4, 'norte', 'Norte'), ($2, $4, 'centro', 'Centro'), ($3, $5, 'sur', 'Sur')
    `, [north, center, south, company, otherCompany])
    await client.query(`
      INSERT INTO dentalv.accounts (id, email, name)
      SELECT id, id::text || '@example.test', 'Cuenta ficticia' FROM unnest($1::uuid[]) AS fixture(id)
    `, [[account, southAccount]])
    await client.query(`
      INSERT INTO dentalv.memberships (company_id, account_id) VALUES ($1, $2), ($3, $4)
    `, [company, account, otherCompany, southAccount])

    const { rows: [dentist, unlinked] } = await client.query(`
      INSERT INTO dentalv.dentists (company_id, given_names, first_last_name, license_number)
      VALUES ($1, 'Elena', 'Prueba', '001234'), ($1, 'Rafael', 'Ejemplo', NULL)
      RETURNING id, account_id, status, license_number, created_at
    `, [company])
    assert.notEqual(dentist.id, unlinked.id)
    assert.equal(dentist.account_id, null)
    assert.equal(unlinked.account_id, null)
    assert.equal(dentist.status, 'active')
    assert.equal(dentist.license_number, '001234')
    assert.ok(dentist.created_at instanceof Date)

    const assign = `
      INSERT INTO dentalv.dentist_site_assignments (company_id, dentist_id, site_id) VALUES ($1, $2, $3)
    `
    await client.query(assign, [company, dentist.id, north])
    await client.query(assign, [company, dentist.id, center])

    const link = 'UPDATE dentalv.dentists SET account_id = $1 WHERE company_id = $2 AND id = $3'
    await client.query(link, [account, company, dentist.id])

    const attempts = [
      { sql: assign, values: [company, dentist.id, south], code: '23503', constraint: 'dentist_site_assignments_site_company_fk' },
      { sql: assign, values: [otherCompany, dentist.id, south], code: '23503', constraint: 'dentist_site_assignments_dentist_company_fk' },
      { sql: assign, values: [company, dentist.id, north], code: '23505', constraint: 'dentist_site_assignments_pkey' },
      { sql: link, values: [southAccount, company, unlinked.id], code: '23503', constraint: 'dentists_account_company_fk' },
      { sql: link, values: [account, company, unlinked.id], code: '23505', constraint: 'dentists_company_account_key' },
    ]
    for (const { sql, values, code, constraint } of attempts) {
      await client.query('SAVEPOINT invalid_dentist_link')
      try {
        await assert.rejects(client.query(sql, values), { code, constraint })
      } finally {
        await client.query('ROLLBACK TO SAVEPOINT invalid_dentist_link')
        await client.query('RELEASE SAVEPOINT invalid_dentist_link')
      }
    }

    await client.query(`
      UPDATE dentalv.dentist_site_assignments SET status = 'inactive'
      WHERE company_id = $1 AND dentist_id = $2 AND site_id = $3
    `, [company, dentist.id, center])
    const { rows: assignments } = await client.query(`
      SELECT site_id, status FROM dentalv.dentist_site_assignments WHERE company_id = $1 AND dentist_id = $2
    `, [company, dentist.id])
    assert.deepEqual(new Map(assignments.map(row => [row.site_id, row.status])), new Map([[north, 'active'], [center, 'inactive']]))

    await client.query('UPDATE dentalv.memberships SET is_active = false WHERE company_id = $1 AND account_id = $2', [company, account])
    const { rows: [retained] } = await client.query(`
      SELECT id, account_id, status, license_number, created_at FROM dentalv.dentists WHERE id = $1
    `, [dentist.id])
    assert.deepEqual(retained, { ...dentist, account_id: account })
  } finally {
    await client.query('ROLLBACK').finally(() => client.release())
  }
})
