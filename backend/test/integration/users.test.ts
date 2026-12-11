import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import test from 'node:test'
import { buildApp } from '../../src/app.ts'
import { hashPassword } from '../../src/auth/password.ts'
import { loadLocalDatabaseConfig } from '../../src/db/config.ts'
import { createDatabasePool } from '../../src/db/pool.ts'

const origin = 'https://dentalv.example.test'
const usersPath = '/api/users'

test('la administración de usuarios se limita a la empresa seleccionada', async (t) => {
  const { connectionString } = loadLocalDatabaseConfig(process.env, 'test')
  const pool = createDatabasePool(connectionString)
  const app = buildApp({}, { databaseUrl: connectionString, webOrigin: origin, secureCookie: true })
  const north = { companyId: randomUUID(), siteId: randomUUID() }
  const south = { companyId: randomUUID(), siteId: randomUUID() }
  const companyIds = [north.companyId, south.companyId]
  const accountIds: string[] = []
  const password = randomBytes(24).toString('base64url')

  t.after(async () => {
    try {
      await app.close()
      await pool.query('DELETE FROM dentalv.sessions WHERE account_id = ANY($1::uuid[])', [accountIds])
      await pool.query('DELETE FROM dentalv.site_assignments WHERE company_id = ANY($1::uuid[])', [companyIds])
      await pool.query('DELETE FROM dentalv.membership_roles WHERE company_id = ANY($1::uuid[])', [companyIds])
      await pool.query('DELETE FROM dentalv.memberships WHERE company_id = ANY($1::uuid[])', [companyIds])
      await pool.query('DELETE FROM dentalv.account_credentials WHERE account_id = ANY($1::uuid[])', [accountIds])
      await pool.query('DELETE FROM dentalv.accounts WHERE id = ANY($1::uuid[])', [accountIds])
      await pool.query('DELETE FROM dentalv.sites WHERE company_id = ANY($1::uuid[])', [companyIds])
      await pool.query('DELETE FROM dentalv.companies WHERE id = ANY($1::uuid[])', [companyIds])
    } finally {
      await pool.end()
    }
  })

  for (const site of [north, south]) {
    await pool.query('INSERT INTO dentalv.companies (id, code, name) VALUES ($1::uuid, $1::uuid::text, $2)', [site.companyId, 'Empresa de prueba'])
    await pool.query('INSERT INTO dentalv.sites (id, company_id, code, name) VALUES ($1, $2, $3, $4)', [site.siteId, site.companyId, 'sede', 'Sede de prueba'])
  }

  async function grant(companyId: string, accountId: string, role: string) {
    await pool.query('INSERT INTO dentalv.memberships (company_id, account_id) VALUES ($1, $2)', [companyId, accountId])
    await pool.query('INSERT INTO dentalv.membership_roles (company_id, account_id, role_code) VALUES ($1, $2, $3)', [companyId, accountId, role])
  }

  async function createFixture(site: typeof north, role: 'administrator' | 'receptionist') {
    const email = `${randomUUID()}@example.test`
    const { rows: [{ id }] } = await pool.query<{ id: string }>(`
      INSERT INTO dentalv.accounts (email, name) VALUES ($1, $2) RETURNING id
    `, [email, role])
    accountIds.push(id)
    await pool.query('INSERT INTO dentalv.account_credentials (account_id, password_hash) VALUES ($1, $2)', [id, await hashPassword(password)])
    await grant(site.companyId, id, role)
    if (role === 'receptionist') {
      await pool.query('INSERT INTO dentalv.site_assignments (company_id, account_id, site_id) VALUES ($1, $2, $3)', [site.companyId, id, site.siteId])
    }
    return { id, email }
  }

  async function login(email: string) {
    const response = await app.inject({
      method: 'POST', url: '/api/auth/login', headers: { origin }, payload: { email, password },
    })
    assert.equal(response.statusCode, 200, response.body)
    return String(response.headers['set-cookie']).split(';')[0]
  }

  async function select(cookie: string, site: typeof north) {
    const response = await app.inject({ method: 'POST', url: '/api/auth/context', headers: { origin, cookie }, payload: site })
    assert.equal(response.statusCode, 200, response.body)
  }

  const get = (url: string, cookie?: string) => app.inject({ url, headers: cookie ? { cookie } : {} })
  const change = (method: 'POST' | 'PUT' | 'PATCH', url: string, cookie: string, payload: object) => (
    app.inject({ method, url, headers: { origin, cookie }, payload })
  )

  const adminA = await createFixture(north, 'administrator')
  const adminB = await createFixture(south, 'administrator')
  const receptionA = await createFixture(north, 'receptionist')
  const cookieA = await login(adminA.email)
  const cookieB = await login(adminB.email)
  const receptionCookie = await login(receptionA.email)
  assert.equal((await get(usersPath)).statusCode, 401)
  assert.equal((await get(usersPath, cookieA)).statusCode, 403)
  await select(cookieA, north)
  await select(cookieB, south)
  await select(receptionCookie, north)

  const demo = { email: `${randomUUID()}@example.test`, name: 'Usuario nuevo', password, roles: ['receptionist'] }
  let newId: string

  await t.test('solo administración puede consultar o dar de alta en su empresa', async () => {
    assert.equal((await get(usersPath, receptionCookie)).statusCode, 403)
    assert.equal((await change('POST', usersPath, receptionCookie, demo)).statusCode, 403)
    assert.equal((await change('PUT', `${usersPath}/${receptionA.id}/roles`, receptionCookie, { roles: ['administrator'] })).statusCode, 403)
    assert.equal((await change('PATCH', `${usersPath}/${receptionA.id}/membership`, receptionCookie, { isActive: false })).statusCode, 403)

    const created = await change('POST', usersPath, cookieA, { ...demo, companyId: south.companyId })
    assert.equal(created.statusCode, 201, created.body)
    newId = created.json().id
    accountIds.push(newId)
    assert.deepEqual(created.json(), {
      id: newId, email: demo.email, name: demo.name, accountActive: true, membershipActive: true, roles: ['receptionist'],
    })
    assert.deepEqual((await get(`${usersPath}/${newId}`, cookieA)).json(), created.json())
    assert.equal((await get(`${usersPath}/${newId}`, cookieB)).statusCode, 404)
    assert.equal((await get(`${usersPath}?limit=1`, cookieA)).json().users.length, 1)
    assert.deepEqual(new Set((await get(usersPath, cookieA)).json().users.map((user: { id: string }) => user.id)), new Set([adminA.id, receptionA.id, newId]))
  })

  await t.test('consultas, altas duplicadas y cambios no exponen ni alteran la otra empresa', async () => {
    const baseline = await get(`${usersPath}/${adminB.id}`, cookieB)
    assert.equal(baseline.statusCode, 200)
    assert.equal((await get(`${usersPath}/${adminB.id}`, cookieA)).statusCode, 404)
    assert.equal((await change('PUT', `${usersPath}/${adminB.id}/roles`, cookieA, { roles: ['dentist'] })).statusCode, 404)
    assert.equal((await change('PATCH', `${usersPath}/${adminB.id}/membership`, cookieA, { isActive: false })).statusCode, 404)
    const duplicate = await change('POST', usersPath, cookieA, { ...demo, email: adminB.email.toUpperCase() })
    assert.equal(duplicate.statusCode, 409)
    assert.deepEqual(duplicate.json(), { message: 'No se pudo completar el alta con ese correo' })
    assert.equal((await get(`${usersPath}/${adminB.id}`, cookieA)).statusCode, 404)
    assert.deepEqual((await get(`${usersPath}/${adminB.id}`, cookieB)).json(), baseline.json())
  })

  await t.test('los roles y el estado de una membresía se pueden cambiar sin afectar otra empresa', async () => {
    await grant(south.companyId, newId, 'administrator')
    await pool.query('INSERT INTO dentalv.site_assignments (company_id, account_id, site_id) VALUES ($1, $2, $3)', [north.companyId, newId, north.siteId])

    const invalidRoles = await change('PUT', `${usersPath}/${newId}/roles`, cookieA, { roles: [] })
    assert.equal(invalidRoles.statusCode, 400)
    const roles = await change('PUT', `${usersPath}/${newId}/roles`, cookieA, { roles: ['dentist'] })
    assert.equal(roles.statusCode, 200, roles.body)
    assert.deepEqual(roles.json().roles, ['dentist'])
    assert.deepEqual((await get(`${usersPath}/${newId}`, cookieB)).json().roles, ['administrator'])

    const newCookieNorth = await login(demo.email)
    const newCookieSouth = await login(demo.email)
    await select(newCookieNorth, north)
    await select(newCookieSouth, south)
    assert.equal((await get(usersPath, newCookieNorth)).statusCode, 403)
    assert.equal((await get(usersPath, newCookieSouth)).statusCode, 200)

    const deactivated = await change('PATCH', `${usersPath}/${newId}/membership`, cookieA, { isActive: false })
    assert.equal(deactivated.statusCode, 200)
    assert.equal(deactivated.json().membershipActive, false)
    assert.equal(deactivated.json().accountActive, true)
    assert.equal((await get('/api/auth/context', newCookieNorth)).statusCode, 403)
    assert.equal((await get('/api/auth/context', newCookieSouth)).statusCode, 200)
    assert.equal((await get(`${usersPath}/${newId}`, cookieB)).json().membershipActive, true)

    const reactivated = await change('PATCH', `${usersPath}/${newId}/membership`, cookieA, { isActive: true })
    assert.equal(reactivated.statusCode, 200)
    assert.equal(reactivated.json().membershipActive, true)
    assert.equal((await get('/api/auth/context', newCookieNorth)).statusCode, 200)
  })
})
