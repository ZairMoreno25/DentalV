import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import test, { type TestContext } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { buildApp } from '../../src/app.ts'
import { loadLocalDatabaseConfig } from '../../src/db/config.ts'
import { createDatabasePool } from '../../src/db/pool.ts'
import { digestToken } from '../../src/modules/auth/session.ts'

const origin = 'https://dentalv.example.test'
const patientsPath = '/api/patients'
const run = promisify(execFile)
const seed = fileURLToPath(new URL('../../scripts/seed.ts', import.meta.url))

async function setupPatientApi(t: TestContext) {
  const { connectionString } = loadLocalDatabaseConfig(process.env, 'test')
  const pool = createDatabasePool(connectionString)
  const app = buildApp({}, { databaseUrl: connectionString, webOrigin: origin, secureCookie: true })
  const created: string[] = []
  const sessions: string[] = []
  t.after(async () => {
    try {
      await app.close()
      await pool.query('DELETE FROM dentalv.patient_changes WHERE patient_id = ANY($1::uuid[])', [created])
      await pool.query('DELETE FROM dentalv.patients WHERE id = ANY($1::uuid[])', [created])
      await pool.query('DELETE FROM dentalv.sessions WHERE id = ANY($1::uuid[])', [sessions])
    } finally {
      await pool.end()
    }
  })

  await run(process.execPath, [seed, 'test'])

  async function demoSession(email: string, siteCode: string) {
    const token = randomBytes(32)
    const { rows: [session] } = await pool.query<{ id: string; company_id: string; site_id: string; account_id: string }>(`
      INSERT INTO dentalv.sessions (account_id, token_digest, company_id, site_id)
      SELECT account.id, $3, membership.company_id, site.id
      FROM dentalv.accounts AS account
      JOIN dentalv.memberships AS membership ON membership.account_id = account.id
      JOIN dentalv.sites AS site ON site.company_id = membership.company_id
      WHERE account.email = $1 AND site.code = $2
      RETURNING id, company_id, site_id, account_id
    `, [email, siteCode, digestToken(token)])
    assert.ok(session)
    sessions.push(session.id)
    return { ...session, cookie: 'dentalv_session=' + token.toString('base64url') }
  }

  async function register(cookie: string, payload: object, expectedSite?: string) {
    const headers = expectedSite ? { origin, cookie, 'x-dentalv-expected-site': expectedSite } : { origin, cookie }
    const response = await app.inject({
      method: 'POST', url: patientsPath, headers, payload,
    })
    if (response.statusCode === 201) created.push(response.json().id)
    return response
  }
  const read = (id: string, cookie: string) => app.inject({ url: patientsPath + '/' + id, headers: { cookie } })
  const search = (q: string, cookie?: string, paging: Record<string, string> = {}) => app.inject({
    url: patientsPath + '?' + new URLSearchParams({ q, ...paging }), headers: cookie ? { cookie } : {},
  })
  return { app, pool, demoSession, register, read, search }
}

test('la API registra, busca y consulta pacientes dentro de la empresa de la sesión', async (t) => {
  const { pool, demoSession, register, read, search } = await setupPatientApi(t)
  const north = await demoSession('recepcion.norte@dentalv.test', 'norte')
  const center = await demoSession('recepcion.centro@dentalv.test', 'centro')
  const south = await demoSession('recepcion.sur@dentalv.test', 'sur')
  const dentist = await demoSession('odontologia.norte@dentalv.test', 'norte')
  const suffix = randomUUID()
  const names = 'Álex ' + suffix
  const northInput = {
    givenNames: names, firstLastName: 'Prúeba', birthDate: '1984-02-29',
    phone: '+52 55-5555-0101', email: 'alex@example.test',
  }
  const centerInput = { givenNames: '  ALEX   ' + suffix, firstLastName: 'PRUEBA' }
  const countMatches = async () => {
    const { rows: [result] } = await pool.query<{ count: number }>(`
      SELECT count(*)::int AS count FROM dentalv.patients
      WHERE company_id = $1 AND dentalv.normalize_patient_name(given_names) = dentalv.normalize_patient_name($2)
    `, [north.company_id, names])
    return result.count
  }

  assert.equal((await register(dentist.cookie, northInput)).statusCode, 403)
  const invalid = await register(north.cookie, { givenNames: '   ', firstLastName: 'Prueba', birthDate: '2025-02-31', phone: '12', email: 'invalid' })
  assert.equal(invalid.statusCode, 400)
  assert.deepEqual(Object.keys(invalid.json().fieldErrors).sort(), ['birthDate', 'email', 'givenNames', 'phone'])
  assert.equal((await register(north.cookie, { ...northInput, birthDate: '9999-01-01' })).statusCode, 400)
  assert.equal((await register(center.cookie, { ...centerInput, registrationSiteId: north.site_id })).statusCode, 403)
  assert.equal((await register(center.cookie, { ...centerInput, siteId: south.site_id })).statusCode, 403)
  assert.equal((await register(center.cookie, { ...centerInput, companyId: south.company_id })).statusCode, 403)
  assert.equal((await register(center.cookie, centerInput, north.site_id)).statusCode, 403)
  assert.equal(await countMatches(), 0)

  const original = await register(north.cookie, northInput, north.site_id)
  assert.equal(original.statusCode, 201, original.body)
  const first = original.json()
  assert.equal(first.birthDate, '1984-02-29')
  assert.equal(first.phone, '+525555550101')
  assert.equal(first.status, 'active')
  assert.equal(first.version, 1)
  assert.deepEqual(first.registrationSite, { id: north.site_id, name: 'Norte' })
  assert.equal(Object.hasOwn(first, 'createdByAccountId'), false)

  const summary = { id: first.id, fullName: first.fullName, registrationSite: first.registrationSite, status: 'active' }
  for (const term of ['léx ' + suffix, '  ÁLEX\u00a0  ' + suffix + '  PRUEBA  ', first.id.toUpperCase()]) {
    const response = await search(term, center.cookie)
    assert.equal(response.statusCode, 200, response.body)
    assert.deepEqual(response.json(), { patients: [summary], limit: 25, offset: 0 })
  }
  assert.equal((await search('alex')).statusCode, 401)
  assert.equal((await search('alex', dentist.cookie)).statusCode, 403)
  assert.equal((await search('   ', center.cookie)).statusCode, 400)
  assert.equal((await search(names, center.cookie, { limit: '0' })).statusCode, 400)
  for (const term of [names, first.id]) {
    const response = await search(term, south.cookie, { companyId: north.company_id })
    assert.equal(response.statusCode, 200)
    assert.deepEqual(response.json(), { patients: [], limit: 25, offset: 0 })
  }

  const possible = await register(center.cookie, centerInput)
  assert.equal(possible.statusCode, 409, possible.body)
  assert.deepEqual(possible.json(), { code: 'POSSIBLE_DUPLICATE', candidates: [summary] })
  assert.deepEqual((await read(first.id, center.cookie)).json(), first)
  assert.equal(await countMatches(), 1)
  const foreign = await read(first.id, south.cookie)
  assert.equal(foreign.statusCode, 404)
  assert.deepEqual(foreign.json(), (await read(randomUUID(), south.cookie)).json())
  const southRegistration = await register(south.cookie, centerInput)
  assert.equal(southRegistration.statusCode, 201)
  assert.deepEqual((await search(names, south.cookie)).json().patients.map((patient: { id: string }) => patient.id), [southRegistration.json().id])

  const confirmed = await register(center.cookie, { ...centerInput, confirmDistinctFrom: [first.id] })
  assert.equal(confirmed.statusCode, 201, confirmed.body)
  const second = confirmed.json()
  assert.notEqual(second.id, first.id)
  assert.deepEqual(second.registrationSite, { id: center.site_id, name: 'Centro' })
  const { rows: [audit] } = await pool.query(`
    SELECT created_by_account_id, duplicate_confirmed_at = created_at AS confirmed_at_registration
    FROM dentalv.patients WHERE id = $1
  `, [second.id])
  assert.deepEqual(audit, { created_by_account_id: center.account_id, confirmed_at_registration: true })
  const both = (await search(names, center.cookie)).json().patients
  assert.deepEqual(new Set(both.map((patient: { id: string }) => patient.id)), new Set([first.id, second.id]))
  const pageOne = (await search(names, center.cookie, { limit: '1' })).json()
  const pageTwo = (await search(names, center.cookie, { limit: '1', offset: '1' })).json()
  assert.deepEqual(pageOne, { patients: [both[0]], limit: 1, offset: 0 })
  assert.deepEqual(pageTwo, { patients: [both[1]], limit: 1, offset: 1 })
  const outdated = await register(center.cookie, { ...centerInput, confirmDistinctFrom: [first.id] })
  assert.equal(outdated.statusCode, 409)
  assert.deepEqual(new Set(outdated.json().candidates.map((patient: { id: string }) => patient.id)), new Set([first.id, second.id]))
  assert.equal(await countMatches(), 2)

  const parallelInput = { ...centerInput, givenNames: 'Otra ' + suffix }
  const attempts = await Promise.all([register(north.cookie, parallelInput), register(center.cookie, parallelInput)])
  assert.deepEqual(attempts.map(response => response.statusCode).sort(), [201, 409])
  const inserted = attempts.find(response => response.statusCode === 201)?.json()
  const warning = attempts.find(response => response.statusCode === 409)?.json()
  assert.equal(warning.candidates[0].id, inserted.id)
})

test('la API edita e inactiva fichas con auditoría y aislamiento entre empresas', async (t) => {
  const { app, pool, demoSession, register, read, search } = await setupPatientApi(t)
  const north = await demoSession('recepcion.norte@dentalv.test', 'norte')
  const center = await demoSession('recepcion.centro@dentalv.test', 'centro')
  const admin = await demoSession('administracion@dentalv.test', 'centro')
  const south = await demoSession('recepcion.sur@dentalv.test', 'sur')
  const southAdmin = await demoSession('administracion.sur@dentalv.test', 'sur')
  const dentist = await demoSession('odontologia.norte@dentalv.test', 'norte')
  const suffix = randomUUID()
  const revisedName = 'Ana María ' + suffix

  async function newPatient(actor: typeof north, givenNames: string, firstLastName = 'Prueba') {
    const response = await register(actor.cookie, { givenNames, firstLastName }, actor.site_id)
    assert.equal(response.statusCode, 201, response.body)
    return response.json()
  }

  const mutate = (
    actor: typeof north, method: 'PATCH' | 'POST', id: string, payload: object, expectedSite: string | null = actor.site_id,
  ) => app.inject({
    method, url: `${patientsPath}/${id}${method === 'POST' ? '/inactivate' : ''}`, payload,
    headers: { origin, cookie: actor.cookie, ...(expectedSite === null ? {} : { 'x-dentalv-expected-site': expectedSite }) },
  })
  const audit = (id: string) => pool.query(`
    SELECT company_id, site_id, account_id, action, version, changed_fields, created_at
    FROM dentalv.patient_changes WHERE patient_id = $1 ORDER BY version
  `, [id]).then(result => result.rows)

  const original = await newPatient(north, 'Original ' + suffix)
  const homonym = await newPatient(south, revisedName, 'Pruebas')
  const candidate = await newPatient(north, 'Coincidencia ' + suffix)
  const correction = {
    givenNames: revisedName, firstLastName: 'Pruebas', secondLastName: 'García',
    birthDate: '1990-03-12', phone: '+525512345678', email: 'ana@example.test',
  }

  await t.test('Recepción de Centro corrige todos los campos y Norte conserva el origen', async () => {
    const response = await mutate(center, 'PATCH', original.id, { version: 1, ...correction })
    assert.equal(response.statusCode, 200, response.body)
    const edited = {
      ...original, ...correction, version: 2,
      fullName: `${correction.givenNames} ${correction.firstLastName} ${correction.secondLastName}`,
    }
    assert.deepEqual(response.json(), edited)
    assert.deepEqual((await read(original.id, north.cookie)).json(), edited)
    assert.deepEqual((await search(revisedName, north.cookie)).json().patients, [{
      id: original.id, fullName: edited.fullName, registrationSite: original.registrationSite, status: 'active',
    }])
    const [event] = await audit(original.id)
    assert.deepEqual(event, {
      company_id: center.company_id, site_id: center.site_id, account_id: center.account_id, action: 'edit',
      version: 2, changed_fields: ['givenNames', 'firstLastName', 'secondLastName', 'birthDate', 'phone', 'email'],
      created_at: event.created_at,
    })
    assert.ok(event.created_at instanceof Date)
    const same = await mutate(center, 'PATCH', original.id, { version: 2, phone: '+52 55-1234-5678' })
    assert.equal(same.statusCode, 200, same.body)
    assert.deepEqual(same.json(), edited)
    assert.equal((await audit(original.id)).length, 1)
  })

  await t.test('las solicitudes denegadas o inválidas conservan la ficha y el historial', async () => {
    const before = (await read(original.id, north.cookie)).json()
    assert.equal((await mutate(center, 'POST', original.id, { version: 2 })).statusCode, 403)
    assert.equal((await mutate(dentist, 'PATCH', original.id, { version: 2, phone: null })).statusCode, 403)
    assert.equal((await mutate(center, 'PATCH', original.id, { version: 2, phone: null, registrationSiteId: center.site_id })).statusCode, 403)
    assert.equal((await mutate(center, 'PATCH', original.id, { version: 2, phone: null }, north.site_id)).statusCode, 403)
    assert.equal((await mutate(center, 'PATCH', original.id, { version: 2, phone: null }, null)).statusCode, 400)
    assert.equal((await mutate(center, 'PATCH', original.id, { version: '2', phone: null })).statusCode, 400)
    assert.equal((await mutate(center, 'PATCH', original.id, { version: 2, status: 'inactive' })).statusCode, 400)
    const invalid = await mutate(center, 'PATCH', original.id, { version: 2, phone: '3', birthDate: '9999-01-01' })
    assert.equal(invalid.statusCode, 400)
    assert.deepEqual(Object.keys(invalid.json().fieldErrors).sort(), ['birthDate', 'phone'])
    const revoked = await demoSession('recepcion.centro@dentalv.test', 'centro')
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/logout', headers: { origin, cookie: revoked.cookie } })).statusCode, 204)
    assert.equal((await mutate(revoked, 'PATCH', original.id, { version: 2, phone: null })).statusCode, 401)
    assert.deepEqual((await read(original.id, north.cookie)).json(), before)
    assert.equal((await audit(original.id)).length, 1)
  })

  await t.test('una corrección detecta duplicados activos e inactivos de su empresa', async () => {
    for (const status of ['active', 'inactive']) {
      const response = await mutate(center, 'PATCH', original.id, { version: 2, givenNames: candidate.givenNames, firstLastName: candidate.firstLastName })
      assert.equal(response.statusCode, 409, response.body)
      assert.equal(response.json().code, 'POSSIBLE_DUPLICATE')
      assert.deepEqual(response.json().candidates, [{
        id: candidate.id, fullName: candidate.fullName, registrationSite: candidate.registrationSite, status,
      }])
      if (status === 'active') assert.equal((await mutate(admin, 'POST', candidate.id, { version: 1 })).statusCode, 200)
    }
    const duplicate = await register(center.cookie, { givenNames: candidate.givenNames, firstLastName: candidate.firstLastName })
    assert.equal(duplicate.statusCode, 409)
    assert.equal(duplicate.json().candidates[0].status, 'inactive')
    assert.equal((await audit(original.id)).length, 1)
  })

  async function checkIsolation() {
    for (const actor of [south, southAdmin]) {
      for (const status of ['active', 'inactive']) {
        for (const term of [revisedName, original.id]) {
          const response = await search(term, actor.cookie, { status })
          assert.equal(response.statusCode, 200)
          assert.deepEqual(response.json().patients.map((item: { id: string }) => item.id),
            term === revisedName && status === 'active' ? [homonym.id] : [])
        }
      }
      const hidden = await read(original.id, actor.cookie)
      assert.equal(hidden.statusCode, 404)
      assert.deepEqual(hidden.json(), (await read(randomUUID(), actor.cookie)).json())
      const edit = await mutate(actor, 'PATCH', original.id, { version: 1, phone: null })
      assert.equal(edit.statusCode, 404)
      assert.deepEqual(edit.json(), hidden.json())
    }
    const inactivate = await mutate(southAdmin, 'POST', original.id, { version: 1 })
    assert.equal(inactivate.statusCode, 404)
    assert.deepEqual(inactivate.json(), { message: 'Paciente no encontrado' })
  }

  await t.test('Sur queda aislado y una edición concurrente usa una sola versión', async () => {
    await checkIsolation()
    const updates = await Promise.all([
      mutate(center, 'PATCH', original.id, { version: 2, phone: null }),
      mutate(north, 'PATCH', original.id, { version: 2, email: null }),
    ])
    assert.deepEqual(updates.map(response => response.statusCode).sort(), [200, 409])
    const conflict = updates.find(response => response.statusCode === 409)?.json()
    assert.equal(conflict.code, 'PATIENT_VERSION_CONFLICT')
    assert.equal(conflict.currentVersion, 3)
    const saved = updates.find(response => response.statusCode === 200)?.json()
    assert.ok(saved.phone === null || saved.email === null)
    assert.equal((await audit(original.id)).length, 2)
  })

  await t.test('solo Administración inactiva y las dos sedes consultan el estado', async () => {
    assert.equal((await mutate(admin, 'POST', original.id, { version: 2 })).json().code, 'PATIENT_VERSION_CONFLICT')
    const response = await mutate(admin, 'POST', original.id, { version: 3 })
    assert.equal(response.statusCode, 200, response.body)
    const inactive = response.json()
    assert.equal(inactive.status, 'inactive')
    assert.equal(inactive.version, 4)
    assert.deepEqual(inactive.registrationSite, original.registrationSite)
    const retry = await mutate(admin, 'POST', original.id, { version: 3 })
    assert.equal(retry.statusCode, 200)
    assert.deepEqual(retry.json(), inactive)
    for (const actor of [north, center]) {
      assert.deepEqual((await search(original.id, actor.cookie)).json().patients, [])
      const { patients } = (await search(original.id, actor.cookie, { status: 'inactive' })).json()
      assert.deepEqual(patients.map((item: { id: string }) => item.id), [original.id])
      assert.deepEqual((await read(original.id, actor.cookie)).json(), inactive)
    }
    assert.equal((await search(original.id, center.cookie, { status: 'all' })).statusCode, 400)
    const edit = await mutate(center, 'PATCH', original.id, { version: 4, phone: null })
    assert.equal(edit.statusCode, 409)
    assert.equal(edit.json().code, 'PATIENT_INACTIVE')
    const events = await audit(original.id)
    assert.equal(events.length, 3)
    const { created_at, ...lastEvent } = events[2]
    assert.ok(created_at instanceof Date)
    assert.deepEqual(lastEvent, {
      company_id: admin.company_id, account_id: admin.account_id, site_id: center.site_id,
      action: 'inactivate', version: 4, changed_fields: ['status'],
    })
    await checkIsolation()
    assert.equal((await mutate(south, 'PATCH', homonym.id, { version: 1, phone: correction.phone })).statusCode, 200)
    assert.equal((await mutate(southAdmin, 'POST', homonym.id, { version: 2 })).statusCode, 200)
  })

  await t.test('si falla el registro del evento, la edición se revierte', async () => {
    const patient = await newPatient(north, 'Transacción ' + suffix)
    await pool.query(`
      INSERT INTO dentalv.patient_changes (company_id, patient_id, site_id, account_id, action, changed_fields, version)
      VALUES ($1, $2, $3, $4, 'edit', ARRAY['phone'], 2)
    `, [north.company_id, patient.id, north.site_id, north.account_id])
    const edit = await mutate(center, 'PATCH', patient.id, { version: 1, phone: correction.phone })
    assert.equal(edit.statusCode, 500)
    assert.deepEqual((await read(patient.id, north.cookie)).json(), patient)
    assert.equal((await audit(patient.id)).length, 1)
  })
})
