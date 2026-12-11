import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { loadLocalDatabaseConfig } from '../../src/db/config.ts'
import { createDatabasePool } from '../../src/db/pool.ts'

test('una ficha de paciente exige la sede y la cuenta registradora de su empresa', async () => {
  const { connectionString } = loadLocalDatabaseConfig(process.env, 'test')
  const pool = createDatabasePool(connectionString)
  try {
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const firstCompany = randomUUID()
      const secondCompany = randomUUID()
      const north = randomUUID()
      const south = randomUUID()
      const account = randomUUID()

      await client.query(`
        INSERT INTO dentalv.companies (id, code, name)
        VALUES ($1::uuid, $1::uuid::text, 'Empresa A'), ($2::uuid, $2::uuid::text, 'Empresa B')
      `, [firstCompany, secondCompany])
      await client.query(`
        INSERT INTO dentalv.sites (id, company_id, code, name)
        VALUES ($1, $2, 'norte', 'Norte'), ($3, $4, 'sur', 'Sur')
      `, [north, firstCompany, south, secondCompany])
      await client.query(`
        INSERT INTO dentalv.accounts (id, email, name)
        VALUES ($1::uuid, $1::uuid::text || '@example.test', 'Cuenta de prueba')
      `, [account])
      await client.query('INSERT INTO dentalv.memberships (company_id, account_id) VALUES ($1, $2)', [firstCompany, account])

      const insertPatient = `
        INSERT INTO dentalv.patients (company_id, registration_site_id, created_by_account_id, given_names, first_last_name)
        VALUES ($1, $2, $3, 'Alex', 'Prueba')
        RETURNING id, company_id, registration_site_id, created_by_account_id, created_at, duplicate_confirmed_at
      `
      const { rows: [patient] } = await client.query(insertPatient, [firstCompany, north, account])
      assert.ok(patient.id)
      assert.equal(patient.company_id, firstCompany)
      assert.equal(patient.registration_site_id, north)
      assert.equal(patient.created_by_account_id, account)
      assert.ok(patient.created_at instanceof Date)
      assert.equal(patient.duplicate_confirmed_at, null)

      const invalidReferences = [
        { sql: insertPatient, values: [firstCompany, south, account], constraint: 'patients_registration_site_company_fk' },
        { sql: insertPatient, values: [secondCompany, south, account], constraint: 'patients_creator_company_fk' },
        {
          sql: 'UPDATE dentalv.patients SET registration_site_id = $1 WHERE id = $2',
          values: [south, patient.id], constraint: 'patients_registration_site_company_fk',
        },
      ]
      for (const { sql, values, constraint } of invalidReferences) {
        await client.query('SAVEPOINT invalid_patient_reference')
        try {
          await assert.rejects(client.query(sql, values), { code: '23503', constraint })
        } finally {
          await client.query('ROLLBACK TO SAVEPOINT invalid_patient_reference')
          await client.query('RELEASE SAVEPOINT invalid_patient_reference')
        }
      }

      const { rows: [retained] } = await client.query(`
        SELECT id, registration_site_id FROM dentalv.patients WHERE company_id = ANY($1::uuid[])
      `, [[firstCompany, secondCompany]])
      assert.deepEqual(retained, { id: patient.id, registration_site_id: north })
    } finally {
      await client.query('ROLLBACK').finally(() => client.release())
    }
  } finally {
    await pool.end()
  }
})
