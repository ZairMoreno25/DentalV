import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import type { PoolClient } from 'pg'
import { loadLocalDatabaseConfig } from '../../src/db/config.ts'
import { createDatabasePool } from '../../src/db/pool.ts'

const insertAssignment = `
  INSERT INTO dentalv.site_assignments (company_id, account_id, site_id)
  VALUES ($1, $2, $3)
`

async function assertAssignmentRejected(client: PoolClient, values: string[], constraint: string) {
  await client.query('SAVEPOINT assignment_attempt')
  try {
    await assert.rejects(client.query(insertAssignment, values), { code: '23503', constraint })
  } finally {
    await client.query('ROLLBACK TO SAVEPOINT assignment_attempt')
    await client.query('RELEASE SAVEPOINT assignment_attempt')
  }
}

test('las asignaciones exigen que la membresía y la sede sean de la misma empresa', async () => {
  const { connectionString } = loadLocalDatabaseConfig(process.env, 'test')
  const pool = createDatabasePool(connectionString)

  try {
    const client = await pool.connect()
    try {
      await client.query('BEGIN')

      const firstCompany = randomUUID()
      const secondCompany = randomUUID()
      const north = randomUUID()
      const center = randomUUID()
      const south = randomUUID()
      const account = randomUUID()

      await client.query(`
        INSERT INTO dentalv.companies (id, code, name)
        VALUES ($1::uuid, $1::uuid::text, 'Empresa de prueba A'),
               ($2::uuid, $2::uuid::text, 'Empresa de prueba B')
      `, [firstCompany, secondCompany])
      await client.query(`
        INSERT INTO dentalv.sites (id, company_id, code, name)
        VALUES ($1, $4, 'norte', 'Norte'), ($2, $4, 'centro', 'Centro'), ($3, $5, 'sur', 'Sur')
      `, [north, center, south, firstCompany, secondCompany])
      await client.query(`
        INSERT INTO dentalv.accounts (id, email, name)
        VALUES ($1::uuid, $1::uuid::text || '@example.test', 'Cuenta de prueba')
      `, [account])
      await client.query(`
        INSERT INTO dentalv.memberships (company_id, account_id) VALUES ($1, $2)
      `, [firstCompany, account])
      await client.query(`
        INSERT INTO dentalv.membership_roles (company_id, account_id, role_code)
        VALUES ($1, $2, 'dentist'), ($1, $2, 'receptionist')
      `, [firstCompany, account])

      assert.equal((await client.query(insertAssignment, [firstCompany, account, north])).rowCount, 1)
      assert.equal((await client.query(insertAssignment, [firstCompany, account, center])).rowCount, 1)
      await assertAssignmentRejected(client, [firstCompany, account, south], 'site_assignments_site_company_fk')
      await assertAssignmentRejected(client, [secondCompany, account, south], 'site_assignments_membership_fk')

      await client.query(`
        INSERT INTO dentalv.memberships (company_id, account_id) VALUES ($1, $2)
      `, [secondCompany, account])
      await client.query(`
        INSERT INTO dentalv.membership_roles (company_id, account_id, role_code)
        VALUES ($1, $2, 'receptionist')
      `, [secondCompany, account])
      assert.equal((await client.query(insertAssignment, [secondCompany, account, south])).rowCount, 1)
    } finally {
      await client.query('ROLLBACK').finally(() => client.release())
    }
  } finally {
    await pool.end()
  }
})
