import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { loadLocalDatabaseConfig } from '../../src/db/config.ts'
import { createDatabasePool } from '../../src/db/pool.ts'

test('el estado y el historial de pacientes conservan el alta y el ámbito de empresa', async (t) => {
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
    const northAccount = randomUUID()
    const centerAccount = randomUUID()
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
    `, [[northAccount, centerAccount, southAccount]])
    await client.query(`
      INSERT INTO dentalv.memberships (company_id, account_id) VALUES ($1, $2), ($1, $3), ($4, $5)
    `, [company, northAccount, centerAccount, otherCompany, southAccount])
    const { rows: [patient] } = await client.query(`
      INSERT INTO dentalv.patients (company_id, registration_site_id, created_by_account_id, given_names, first_last_name)
      VALUES ($1, $2, $3, 'Álex', 'Prueba')
      RETURNING id, status, version, created_at
    `, [company, north, northAccount])
    assert.equal(patient.status, 'active')
    assert.equal(patient.version, 1)

    const insertChange = `
      INSERT INTO dentalv.patient_changes (patient_id, company_id, site_id, account_id, version, action, changed_fields)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING site_id, account_id, version, action, changed_fields, created_at
    `
    const validEdit = [patient.id, company, center, centerAccount, 2, 'edit', ['givenNames', 'birthDate']]
    await client.query(`
      UPDATE dentalv.patients SET given_names = 'Álex Daniel', birth_date = '1990-03-12', version = 2 WHERE id = $1
    `, [patient.id])
    const { rows: [edit] } = await client.query(insertChange, validEdit)
    assert.equal(edit.site_id, center)
    assert.equal(edit.account_id, centerAccount)
    assert.equal(edit.action, 'edit')
    assert.equal(edit.version, 2)
    assert.deepEqual(edit.changed_fields, ['givenNames', 'birthDate'])
    assert.ok(edit.created_at instanceof Date)

    await client.query("UPDATE dentalv.patients SET status = 'inactive', version = 3 WHERE id = $1", [patient.id])
    await client.query(insertChange, [patient.id, company, center, centerAccount, 3, 'inactivate', ['status']])

    const rejectedChanges = [
      { values: [patient.id, otherCompany, south, southAccount, 4, 'edit', ['phone']], code: '23503', constraint: 'patient_changes_patient_company_fk' },
      { values: [patient.id, company, south, centerAccount, 4, 'edit', ['phone']], code: '23503', constraint: 'patient_changes_site_company_fk' },
      { values: [patient.id, company, center, southAccount, 4, 'edit', ['phone']], code: '23503', constraint: 'patient_changes_account_company_fk' },
      { values: validEdit, code: '23505', constraint: 'patient_changes_pkey' },
      { values: [patient.id, company, center, centerAccount, 4, 'edit', []], code: '23514', constraint: 'patient_changes_action_fields_check' },
      { values: [patient.id, company, center, centerAccount, 4, 'edit', ['registrationSite']], code: '23514', constraint: 'patient_changes_action_fields_check' },
      { values: [patient.id, company, center, centerAccount, 4, 'inactivate', ['phone']], code: '23514', constraint: 'patient_changes_action_fields_check' },
    ]
    for (const { values, code, constraint } of rejectedChanges) {
      await client.query('SAVEPOINT invalid_change')
      await assert.rejects(client.query(insertChange, values), { code, constraint })
      await client.query('ROLLBACK TO SAVEPOINT invalid_change')
      await client.query('RELEASE SAVEPOINT invalid_change')
    }

    const { rows: [retained] } = await client.query(`
      SELECT id, company_id, registration_site_id, created_by_account_id, created_at, status, version
      FROM dentalv.patients WHERE id = $1
    `, [patient.id])
    assert.deepEqual(retained, {
      id: patient.id, company_id: company, registration_site_id: north, created_by_account_id: northAccount,
      created_at: patient.created_at, status: 'inactive', version: 3,
    })
    const { rows: changes } = await client.query(`
      SELECT action, version FROM dentalv.patient_changes WHERE company_id = $1 AND patient_id = $2 ORDER BY version
    `, [company, patient.id])
    assert.deepEqual(changes, [{ action: 'edit', version: 2 }, { action: 'inactivate', version: 3 }])
  } finally {
    await client.query('ROLLBACK').finally(() => client.release())
  }
})
