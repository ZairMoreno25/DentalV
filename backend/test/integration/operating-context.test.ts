import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import test from 'node:test'
import { buildApp } from '../../src/app.ts'
import { hashPassword } from '../../src/auth/password.ts'
import { loadLocalDatabaseConfig } from '../../src/db/config.ts'
import { createDatabasePool } from '../../src/db/pool.ts'
import { requireOperatingContext } from '../../src/modules/auth/context.ts'

const webOrigin = 'https://dentalv.example.test'
const contextPath = '/api/auth/context'
const contextsPath = '/api/auth/contexts'

test('selección de empresa y sede y permisos vigentes por rol', async (t) => {
  const { connectionString } = loadLocalDatabaseConfig(process.env, 'test')
  const pool = createDatabasePool(connectionString)
  const app = buildApp({}, { databaseUrl: connectionString, webOrigin, secureCookie: true })
  const firstCompany = randomUUID()
  const secondCompany = randomUUID()
  const companyIds = [firstCompany, secondCompany]
  const north = { companyId: firstCompany, siteId: randomUUID() }
  const center = { companyId: firstCompany, siteId: randomUUID() }
  const south = { companyId: secondCompany, siteId: randomUUID() }
  const accountIds: string[] = []

  app.get('/test/administrator', async (request, reply) => {
    const context = await requireOperatingContext(pool, request, reply, ['administrator'])
    if (context) return { companyId: context.companyId }
  })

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

  await pool.query(`
    INSERT INTO dentalv.companies (id, code, name)
    VALUES ($1::uuid, $1::uuid::text, 'Empresa A'), ($2::uuid, $2::uuid::text, 'Empresa B')
  `, companyIds)
  await pool.query(`
    INSERT INTO dentalv.sites (id, company_id, code, name)
    VALUES ($1, $4, 'norte', 'Norte'), ($2, $4, 'centro', 'Centro'), ($3, $5, 'sur', 'Sur')
  `, [north.siteId, center.siteId, south.siteId, ...companyIds])

  const password = randomBytes(24).toString('base64url')
  async function loginAs(role: string, siteId?: string) {
    const email = `${randomUUID()}@example.test`
    const { rows: [{ id }] } = await pool.query<{ id: string }>(`
      INSERT INTO dentalv.accounts (email, name) VALUES ($1, 'Cuenta de prueba') RETURNING id
    `, [email])
    accountIds.push(id)
    await pool.query('INSERT INTO dentalv.account_credentials (account_id, password_hash) VALUES ($1, $2)', [id, await hashPassword(password)])
    await pool.query('INSERT INTO dentalv.memberships (company_id, account_id) VALUES ($1, $2)', [firstCompany, id])
    await pool.query('INSERT INTO dentalv.membership_roles (company_id, account_id, role_code) VALUES ($1, $2, $3)', [firstCompany, id, role])
    if (siteId) {
      await pool.query('INSERT INTO dentalv.site_assignments (company_id, account_id, site_id) VALUES ($1, $2, $3)', [firstCompany, id, siteId])
    }
    const response = await app.inject({ method: 'POST', url: '/api/auth/login', headers: { origin: webOrigin }, payload: { email, password } })
    assert.equal(response.statusCode, 200, response.body)
    return { id, cookie: String(response.headers['set-cookie']).split(';')[0] }
  }

  const reception = await loginAs('receptionist', north.siteId)
  const administration = await loginAs('administrator')
  const dentist = await loginAs('dentist', center.siteId)
  const select = (cookie: string, payload: { companyId: string, siteId: string }, origin = webOrigin) => app.inject({
    method: 'POST', url: contextPath, headers: { cookie, origin }, payload,
  })
  const get = (url: string, cookie?: string) => app.inject({ url, headers: cookie ? { cookie } : {} })

  await t.test('recepción solo puede operar desde su sede asignada', async () => {
    assert.equal((await get(contextsPath)).statusCode, 401)
    assert.equal((await get(contextPath, reception.cookie)).statusCode, 403)

    const available = await get(contextsPath, reception.cookie)
    assert.deepEqual(available.json(), { contexts: [{
      ...north, companyName: 'Empresa A', siteName: 'Norte', roles: ['receptionist'],
    }] })
    const selected = await select(reception.cookie, north)
    assert.equal(selected.statusCode, 200, selected.body)
    assert.deepEqual((await get(contextPath, reception.cookie)).json(), selected.json())

    assert.equal((await select(reception.cookie, center)).statusCode, 403)
    assert.equal((await select(reception.cookie, south)).statusCode, 403)
    assert.equal((await select(reception.cookie, { companyId: firstCompany, siteId: south.siteId })).statusCode, 403)
    assert.equal((await select(reception.cookie, { ...north, siteId: 'invalid' })).statusCode, 400)
    assert.equal((await select(reception.cookie, north, 'https://otro.example.test')).statusCode, 403)
    assert.deepEqual((await get(contextPath, reception.cookie)).json(), selected.json())
    assert.equal((await get('/test/administrator', reception.cookie)).statusCode, 403)
  })

  await t.test('administración cubre su empresa y odontología se limita a su asignación', async () => {
    const available = await get(contextsPath, administration.cookie)
    assert.deepEqual(available.json().contexts.map((context: { siteId: string }) => context.siteId), [center.siteId, north.siteId])
    assert.equal((await select(administration.cookie, center)).statusCode, 200)
    assert.equal((await select(administration.cookie, north)).statusCode, 200)
    assert.equal((await select(administration.cookie, south)).statusCode, 403)
    assert.deepEqual((await get('/test/administrator', administration.cookie)).json(), { companyId: firstCompany })

    const selected = await select(dentist.cookie, center)
    assert.equal(selected.statusCode, 200)
    assert.deepEqual(selected.json().roles, ['dentist'])
    assert.equal((await select(dentist.cookie, north)).statusCode, 403)
    assert.equal((await get('/test/administrator', dentist.cookie)).statusCode, 403)
  })

  await t.test('cada consulta vuelve a comprobar la asignación, la membresía, el rol y la sesión', async () => {
    await pool.query('UPDATE dentalv.site_assignments SET is_active = false WHERE company_id = $1 AND account_id = $2', [firstCompany, reception.id])
    assert.equal((await get(contextPath, reception.cookie)).statusCode, 403)
    assert.deepEqual((await get(contextsPath, reception.cookie)).json(), { contexts: [] })

    await pool.query('UPDATE dentalv.memberships SET is_active = false WHERE company_id = $1 AND account_id = $2', [firstCompany, administration.id])
    assert.equal((await get('/test/administrator', administration.cookie)).statusCode, 403)
    assert.equal((await select(administration.cookie, center)).statusCode, 403)

    await pool.query('DELETE FROM dentalv.membership_roles WHERE company_id = $1 AND account_id = $2', [firstCompany, dentist.id])
    assert.equal((await get(contextPath, dentist.cookie)).statusCode, 403)
    const loggedOut = await app.inject({ method: 'POST', url: '/api/auth/logout', headers: { cookie: dentist.cookie, origin: webOrigin } })
    assert.equal(loggedOut.statusCode, 204)
    assert.equal((await get(contextPath, dentist.cookie)).statusCode, 401)
  })
})
