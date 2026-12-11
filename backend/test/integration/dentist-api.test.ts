import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import test from 'node:test'
import { buildApp } from '../../src/app.ts'
import { loadLocalDatabaseConfig } from '../../src/db/config.ts'
import { createDatabasePool } from '../../src/db/pool.ts'
import type { OperatingRole } from '../../src/modules/auth/context.ts'
import { digestToken } from '../../src/modules/auth/session.ts'

const origin = 'https://dentalv.example.test'
const directory = '/api/dentists'

test('la API del directorio limita perfiles, vínculos y asignaciones por empresa y sede', async (t) => {
  const { connectionString } = loadLocalDatabaseConfig(process.env, 'test')
  const pool = createDatabasePool(connectionString)
  const app = buildApp({}, { databaseUrl: connectionString, webOrigin: origin, secureCookie: true })
  const companyA = randomUUID()
  const companyB = randomUUID()
  const companyIds = [companyA, companyB]
  const north = { id: randomUUID(), companyId: companyA }
  const center = { id: randomUUID(), companyId: companyA }
  const south = { id: randomUUID(), companyId: companyB }
  const closed = { id: randomUUID(), companyId: companyA }
  const accountIds: string[] = []

  t.after(async () => {
    try {
      await app.close()
      await pool.query('DELETE FROM dentalv.dentist_site_assignments WHERE company_id = ANY($1::uuid[])', [companyIds])
      await pool.query('DELETE FROM dentalv.dentists WHERE company_id = ANY($1::uuid[])', [companyIds])
      await pool.query('DELETE FROM dentalv.sessions WHERE account_id = ANY($1::uuid[])', [accountIds])
      await pool.query('DELETE FROM dentalv.site_assignments WHERE company_id = ANY($1::uuid[])', [companyIds])
      await pool.query('DELETE FROM dentalv.membership_roles WHERE company_id = ANY($1::uuid[])', [companyIds])
      await pool.query('DELETE FROM dentalv.memberships WHERE company_id = ANY($1::uuid[])', [companyIds])
      await pool.query('DELETE FROM dentalv.accounts WHERE id = ANY($1::uuid[])', [accountIds])
      await pool.query('DELETE FROM dentalv.sites WHERE company_id = ANY($1::uuid[])', [companyIds])
      await pool.query('DELETE FROM dentalv.companies WHERE id = ANY($1::uuid[])', [companyIds])
    } finally {
      await pool.end()
    }
  })

  await pool.query(`
    INSERT INTO dentalv.companies (id, code, name)
    VALUES ($1::uuid, $1::uuid::text, 'Empresa A'), ($2::uuid, $2::uuid::text, 'Empresa B')
  `, companyIds)
  await pool.query(`
    INSERT INTO dentalv.sites (id, company_id, code, name, is_active)
    VALUES ($1, $5, 'norte', 'Norte', true), ($2, $5, 'centro', 'Centro', true),
           ($3, $6, 'sur', 'Sur', true), ($4, $5, 'cerrada', 'Cerrada', false)
  `, [north.id, center.id, south.id, closed.id, ...companyIds])

  async function createAccount(companyId: string, roles: OperatingRole[], sites: string[] = []) {
    const id = randomUUID()
    accountIds.push(id)
    await pool.query('INSERT INTO dentalv.accounts (id, email, name) VALUES ($1, $2, $3)', [id, `${id}@example.test`, 'Cuenta de prueba'])
    await pool.query('INSERT INTO dentalv.memberships (company_id, account_id) VALUES ($1, $2)', [companyId, id])
    await pool.query(`
      INSERT INTO dentalv.membership_roles (company_id, account_id, role_code)
      SELECT $1, $2, code FROM unnest($3::text[]) AS role(code)
    `, [companyId, id, roles])
    await pool.query(`
      INSERT INTO dentalv.site_assignments (company_id, account_id, site_id)
      SELECT $1, $2, id FROM unnest($3::uuid[]) AS site(id)
    `, [companyId, id, sites])
    return id
  }

  async function session(accountId: string, site: typeof north) {
    const token = randomBytes(32)
    await pool.query(`
      INSERT INTO dentalv.sessions (account_id, token_digest, company_id, site_id) VALUES ($1, $2, $3, $4)
    `, [accountId, digestToken(token), site.companyId, site.id])
    return { cookie: `dentalv_session=${token.toString('base64url')}`, siteId: site.id, accountId }
  }

  const admin = await session(await createAccount(companyA, ['administrator']), north)
  const adminCenter = await session(admin.accountId, center)
  const reception = await session(await createAccount(companyA, ['receptionist'], [center.id]), center)
  const adminSur = await session(await createAccount(companyB, ['administrator']), south)
  const dentistAccount = await createAccount(companyA, ['dentist'], [north.id, center.id])
  const dentistNorth = await session(dentistAccount, north)
  const dentistCenter = await session(dentistAccount, center)
  const mixed = await session(await createAccount(companyA, ['dentist', 'receptionist'], [center.id]), center)
  const spareAccount = await createAccount(companyA, ['dentist'], [north.id])

  const get = (url: string, actor?: typeof admin) => app.inject({ url, headers: actor ? { cookie: actor.cookie } : {} })
  const write = (actor: typeof admin, method: 'POST' | 'PATCH' | 'PUT', url: string, payload: object, expectedSite: string | null = actor.siteId) => app.inject({
    method, url, payload, headers: { origin, cookie: actor.cookie, ...(expectedSite === null ? {} : { 'x-dentalv-expected-site': expectedSite }) },
  })
  const profilePath = (id: string) => `${directory}/${id}`
  const assignmentPath = (id: string, site: typeof north) => `${profilePath(id)}/sites/${site.id}`
  const accountPath = (id: string) => `${profilePath(id)}/account`

  async function createProfile(actor: typeof admin, givenNames: string) {
    const response = await write(actor, 'POST', directory, {
      givenNames, firstLastName: 'Pérez', specialty: 'Ortodoncia', licenseNumber: '001234',
      phone: '+52 55-1234-5678', email: 'profesional@example.test',
    })
    assert.equal(response.statusCode, 201, response.body)
    return response.json()
  }

  const original = await createProfile(admin, 'Élena')
  const colleague = await createProfile(admin, 'Martín')
  const ownSur = await createProfile(adminSur, 'Paciente de pruebas')
  const url = profilePath(original.id)
  const assign = (actor: typeof admin, id: string, site: typeof north, status = 'active') =>
    write(actor, 'PUT', assignmentPath(id, site), { status })
  const link = (actor: typeof admin, id: string, accountId: string) => write(actor, 'PUT', accountPath(id), { accountId })
  const listForSite = async (actor: typeof admin, site: typeof north, status = 'active') => {
    const response = await get(`${directory}?siteId=${site.id}&status=${status}`, actor)
    assert.equal(response.statusCode, 200, response.body)
    return response.json().dentists.map((dentist: { id: string }) => dentist.id)
  }

  await t.test('registra perfiles, busca por nombre y protege los datos privados', async () => {
    assert.equal(original.accountId, null)
    assert.equal(original.status, 'active')
    assert.equal(original.licenseNumber, '001234')
    assert.equal(original.phone, '+525512345678')
    assert.equal((await get(url)).statusCode, 401)
    const found = await get(`${directory}?q=elena%20perez`, reception)
    assert.equal(found.statusCode, 200, found.body)
    const summary = { id: original.id, fullName: 'Élena Pérez', specialty: 'Ortodoncia', status: 'active', activeSites: [] }
    assert.deepEqual(found.json(), { dentists: [summary], limit: 25, offset: 0 })
    assert.equal(found.headers['cache-control'], 'no-store')
    assert.deepEqual((await get(url, reception)).json(), summary)
    assert.deepEqual((await get(`${directory}/sites`, reception)).json(), { sites: [
      { id: center.id, name: 'Centro' }, { id: north.id, name: 'Norte' },
    ] })
    assert.equal((await get(`${directory}/sites`, dentistNorth)).statusCode, 403)
    assert.deepEqual((await get(url, adminCenter)).json(), original)
    assert.equal((await get(url, dentistNorth)).statusCode, 403)
    assert.equal((await get(`${directory}/me`, dentistNorth)).statusCode, 404)
    assert.equal((await write(reception, 'POST', directory, { givenNames: 'A', firstLastName: 'B' })).statusCode, 403)
    assert.equal((await write(reception, 'PATCH', url, { specialty: null })).statusCode, 403)
    assert.equal((await assign(reception, original.id, center)).statusCode, 403)
    assert.equal((await write(admin, 'PATCH', url, { specialty: null }, center.id)).statusCode, 403)
    assert.equal((await write(admin, 'PATCH', url, { specialty: null }, null)).statusCode, 400)
    assert.equal((await write(admin, 'PATCH', url, { companyId: companyB })).statusCode, 403)
    assert.equal((await write(admin, 'PATCH', url, { accountId: dentistAccount })).statusCode, 403)
    assert.equal((await write(admin, 'PATCH', url, { unknown: 'value' })).statusCode, 400)
    assert.equal((await write(admin, 'PATCH', url, {})).statusCode, 400)
    const invalid = await write(admin, 'POST', directory, { givenNames: ' ', firstLastName: 'Prueba', phone: '12' })
    assert.equal(invalid.statusCode, 400)
    assert.deepEqual(Object.keys(invalid.json().fieldErrors).sort(), ['givenNames', 'phone'])
    const updated = await write(adminCenter, 'PATCH', url, { phone: null, specialty: 'Endodoncia' })
    assert.equal(updated.statusCode, 200, updated.body)
    assert.deepEqual(updated.json(), { ...original, phone: null, specialty: 'Endodoncia' })
  })

  await t.test('asigna Norte y Centro una vez y conserva el alta de la relación al reactivarla', async () => {
    assert.equal((await assign(admin, original.id, closed)).json().code, 'SITE_INACTIVE')
    assert.equal((await assign(admin, original.id, center, 'inactive')).statusCode, 404)
    assert.equal((await assign(admin, original.id, north)).statusCode, 200)
    const assigned = await assign(admin, original.id, center)
    assert.equal(assigned.statusCode, 200, assigned.body)
    assert.deepEqual((await assign(adminCenter, original.id, center)).json(), assigned.json())
    const getRows = () => pool.query(`
      SELECT site_id, created_at FROM dentalv.dentist_site_assignments
      WHERE company_id = $1 AND dentist_id = $2 ORDER BY site_id
    `, [companyA, original.id]).then(result => result.rows)
    const before = await getRows()
    assert.equal(before.length, 2)
    assert.deepEqual(await listForSite(reception, north), [original.id])
    assert.deepEqual(await listForSite(reception, center), [original.id])
    const disabled = await assign(adminCenter, original.id, center, 'inactive')
    assert.equal(disabled.statusCode, 200, disabled.body)
    assert.deepEqual((await assign(admin, original.id, center, 'inactive')).json(), disabled.json())
    assert.deepEqual(await listForSite(admin, north), [original.id])
    assert.deepEqual(await listForSite(admin, center), [])
    assert.equal(disabled.json().status, 'active')
    assert.deepEqual(disabled.json().siteAssignments.map(({ siteName, status }: { siteName: string; status: string }) => [siteName, status]),
      [['Centro', 'inactive'], ['Norte', 'active']])
    assert.equal((await assign(admin, original.id, center)).statusCode, 200)
    assert.deepEqual(await getRows(), before)
  })

  await t.test('vincula cuentas elegibles y resuelve vínculos concurrentes sin duplicarlos', async () => {
    assert.equal((await link(admin, original.id, reception.accountId)).json().code, 'ACCOUNT_NOT_ELIGIBLE')
    assert.equal((await link(admin, original.id, adminSur.accountId)).statusCode, 404)
    const linked = await link(admin, original.id, dentistAccount)
    assert.equal(linked.statusCode, 200, linked.body)
    assert.equal(linked.json().accountId, dentistAccount)
    assert.deepEqual((await link(admin, original.id, dentistAccount.toUpperCase())).json(), linked.json())
    assert.equal((await link(admin, colleague.id, dentistAccount)).json().code, 'ACCOUNT_ALREADY_LINKED')
    assert.equal((await link(admin, original.id, spareAccount)).json().code, 'PROFILE_ALREADY_LINKED')

    const simultaneous = [await createProfile(admin, 'Concurrencia A'), await createProfile(admin, 'Concurrencia B')]
    const links = await Promise.all(simultaneous.map(profile => link(admin, profile.id, spareAccount)))
    assert.deepEqual(links.map(response => response.statusCode).sort(), [200, 409])
    assert.equal(links.find(response => response.statusCode === 409)?.json().code, 'ACCOUNT_ALREADY_LINKED')
  })

  await t.test('inactivar Centro retira Odontología allí y conserva Norte y los demás roles', async () => {
    for (const actor of [dentistNorth, dentistCenter]) {
      const self = await get(`${directory}/me`, actor)
      assert.equal(self.statusCode, 200, self.body)
      assert.equal(self.json().id, original.id)
    }
    assert.equal((await assign(adminCenter, original.id, center, 'inactive')).statusCode, 200)
    assert.equal((await get('/api/auth/context', dentistCenter)).statusCode, 403)
    assert.equal((await get(`${directory}/me`, dentistCenter)).statusCode, 403)
    assert.deepEqual((await get('/api/auth/contexts', dentistCenter)).json().contexts.map((context: { siteId: string }) => context.siteId), [north.id])
    assert.equal((await get(`${directory}/me`, dentistNorth)).statusCode, 200)

    assert.equal((await assign(admin, colleague.id, north)).statusCode, 200)
    assert.equal((await assign(admin, colleague.id, center)).statusCode, 200)
    assert.equal((await link(admin, colleague.id, mixed.accountId)).statusCode, 200)
    const activeContexts = await get('/api/auth/contexts', mixed)
    assert.deepEqual(activeContexts.json().contexts.map(({ siteId, roles }: { siteId: string; roles: string[] }) => [siteId, roles]),
      [[center.id, ['dentist', 'receptionist']]])
    assert.equal((await assign(admin, colleague.id, center, 'inactive')).statusCode, 200)
    assert.deepEqual((await get('/api/auth/context', mixed)).json().roles, ['receptionist'])
    assert.equal((await get(`${directory}/me`, mixed)).statusCode, 403)
    assert.equal((await get(profilePath(colleague.id), mixed)).statusCode, 200)
  })

  await t.test('Sur no consulta ni modifica un perfil ajeno y puede gestionar el propio', async () => {
    assert.deepEqual((await get(`${directory}/sites`, adminSur)).json(), { sites: [{ id: south.id, name: 'Sur' }] })
    assert.deepEqual((await get(`${directory}?q=elena`, adminSur)).json().dentists, [])
    const foreign = await get(url, adminSur)
    assert.equal(foreign.statusCode, 404)
    assert.deepEqual(foreign.json(), (await get(profilePath(randomUUID()), adminSur)).json())
    const foreignEdit = await write(adminSur, 'PATCH', url, { specialty: 'Ajena' })
    assert.equal(foreignEdit.statusCode, 404)
    assert.deepEqual(foreignEdit.json(), foreign.json())
    const foreignAssign = await assign(adminSur, original.id, south)
    assert.equal(foreignAssign.statusCode, 404)
    assert.deepEqual(foreignAssign.json(), foreign.json())
    const foreignLink = await link(adminSur, original.id, adminSur.accountId)
    assert.equal(foreignLink.statusCode, 404)
    assert.deepEqual(foreignLink.json(), foreign.json())
    assert.equal((await assign(admin, original.id, south)).statusCode, 404)
    assert.equal((await get(`${directory}?siteId=${north.id}`, adminSur)).statusCode, 404)
    assert.equal((await assign(adminSur, ownSur.id, south)).statusCode, 200)
    assert.deepEqual(await listForSite(adminSur, south), [ownSur.id])
    assert.equal((await write(adminSur, 'PATCH', profilePath(ownSur.id), { specialty: 'Periodoncia' })).statusCode, 200)
    assert.equal((await get(url, admin)).json().specialty, 'Endodoncia')
  })

  await t.test('la inactivación del perfil o de la cuenta conserva sus vínculos', async () => {
    const profile = (await get(url, admin)).json()
    const changed = await write(admin, 'PATCH', url, { status: 'inactive' })
    assert.equal(changed.statusCode, 200, changed.body)
    assert.deepEqual(changed.json(), { ...profile, status: 'inactive', activeSites: [] })
    assert.deepEqual(await listForSite(admin, north, 'inactive'), [original.id])
    assert.equal((await get(`${directory}?status=inactive`, reception)).statusCode, 403)
    assert.equal((await get(url, reception)).statusCode, 404)
    assert.equal((await get(`${directory}/me`, dentistNorth)).statusCode, 403)
    assert.equal((await write(admin, 'PATCH', url, { status: 'active' })).statusCode, 200)
    assert.equal((await get(`${directory}/me`, dentistNorth)).statusCode, 200)

    await pool.query('UPDATE dentalv.accounts SET is_active = false WHERE id = $1', [dentistAccount])
    assert.equal((await get(`${directory}/me`, dentistNorth)).statusCode, 401)
    assert.deepEqual((await link(admin, original.id, dentistAccount)).json(), profile)
  })
})
