import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import test from 'node:test'
import { buildApp } from '../../src/app.ts'
import { hashPassword } from '../../src/auth/password.ts'
import { loadAuthConfig } from '../../src/config.ts'
import { loadLocalDatabaseConfig } from '../../src/db/config.ts'
import { createDatabasePool } from '../../src/db/pool.ts'

const webOrigin = 'https://dentalv.example.test'
const loginPath = '/api/auth/login'
const sessionPath = '/api/auth/session'
const logoutPath = '/api/auth/logout'

test('inicio, consulta y cierre de sesión con PostgreSQL', async (t) => {
  const { connectionString } = loadLocalDatabaseConfig(process.env, 'test')
  const pool = createDatabasePool(connectionString)
  const app = buildApp({}, loadAuthConfig({
    DATABASE_URL: connectionString, AUTH_WEB_ORIGIN: webOrigin, NODE_ENV: 'production',
  }))
  const accountIds: string[] = []

  t.after(async () => {
    try {
      await app.close()
      await pool.query('DELETE FROM dentalv.sessions WHERE account_id = ANY($1::uuid[])', [accountIds])
      await pool.query('DELETE FROM dentalv.account_credentials WHERE account_id = ANY($1::uuid[])', [accountIds])
      await pool.query('DELETE FROM dentalv.accounts WHERE id = ANY($1::uuid[])', [accountIds])
    } finally {
      await pool.end()
    }
  })

  const password = randomBytes(24).toString('base64url')
  async function createAccount(isActive: boolean) {
    const email = `${randomUUID()}@example.test`
    const name = 'Cuenta de prueba'
    const { rows: [{ id }] } = await pool.query<{ id: string }>(`
      INSERT INTO dentalv.accounts (email, name, is_active) VALUES ($1, $2, $3) RETURNING id
    `, [email, name, isActive])
    accountIds.push(id)
    await pool.query('INSERT INTO dentalv.account_credentials (account_id, password_hash) VALUES ($1, $2)', [
      id, await hashPassword(password),
    ])
    return { id, email, name }
  }

  const active = await createAccount(true)
  const inactive = await createAccount(false)
  const login = (email: string, submittedPassword = password) => app.inject({
    method: 'POST', url: loginPath, headers: { origin: webOrigin }, payload: { email, password: submittedPassword },
  })
  const readSession = (cookie?: string) => app.inject({ url: sessionPath, headers: cookie ? { cookie } : {} })

  await t.test('el inicio de sesión exige el origen autorizado y limita intentos', async () => {
    const forbidden = await app.inject({ method: 'POST', url: loginPath, payload: { email: active.email, password } })
    assert.equal(forbidden.statusCode, 403)

    const attempt = () => app.inject({
      method: 'POST', url: loginPath, remoteAddress: '198.51.100.20', headers: { origin: webOrigin }, payload: {},
    })
    for (let i = 0; i < 10; i++) assert.equal((await attempt()).statusCode, 400)
    assert.equal((await attempt()).statusCode, 429)
  })

  await t.test('credenciales incorrectas y cuentas inactivas tienen la misma respuesta', async () => {
    for (const response of [
      await login(active.email, 'contraseña-incorrecta'),
      await login('desconocida@example.test'),
      await login(inactive.email),
    ]) {
      assert.equal(response.statusCode, 401)
      assert.deepEqual(response.json(), { message: 'Credenciales inválidas' })
      assert.equal(response.headers['set-cookie'], undefined)
    }
  })

  await t.test('una sesión válida se consulta y el cierre revoca la cookie anterior', async () => {
    const response = await login(` ${active.email.toUpperCase()} `)
    assert.equal(response.statusCode, 200, response.body)
    assert.equal(response.headers['cache-control'], 'no-store')
    const { account, expiresAt } = response.json()
    assert.deepEqual(account, active)
    assert.equal(typeof expiresAt, 'string')
    assert.deepEqual(Object.keys(response.json()).sort(), ['account', 'expiresAt'])

    const setCookie = String(response.headers['set-cookie'])
    const [cookie] = setCookie.split(';')
    const token = cookie.slice('dentalv_session='.length)
    assert.match(cookie, /^dentalv_session=[A-Za-z0-9_-]{43}$/)
    assert.match(setCookie, /; HttpOnly/i)
    assert.match(setCookie, /; Secure/i)
    assert.match(setCookie, /; SameSite=Lax/i)
    const digest = createHash('sha256').update(Buffer.from(token, 'base64url')).digest()
    const { rows: [stored] } = await pool.query(`
      SELECT token_digest, revoked_at FROM dentalv.sessions WHERE account_id = $1
    `, [active.id])
    assert.deepEqual(stored, { token_digest: digest, revoked_at: null })

    const current = await readSession(cookie)
    assert.equal(current.statusCode, 200)
    assert.deepEqual(current.json(), { account: active, expiresAt })
    assert.equal((await readSession()).statusCode, 401)

    const forgedOrigin = await app.inject({ method: 'POST', url: logoutPath, headers: { cookie, origin: 'https://otro.example.test' } })
    assert.equal(forgedOrigin.statusCode, 403)
    assert.equal((await readSession(cookie)).statusCode, 200)

    const logout = await app.inject({ method: 'POST', url: logoutPath, headers: { cookie, origin: webOrigin } })
    assert.equal(logout.statusCode, 204)
    assert.match(String(logout.headers['set-cookie']), /^dentalv_session=;/)
    assert.equal((await readSession(cookie)).statusCode, 401)
    const { rows: [revoked] } = await pool.query('SELECT revoked_at FROM dentalv.sessions WHERE token_digest = $1', [digest])
    assert.ok(revoked.revoked_at instanceof Date)
  })

  await t.test('una sesión expirada o de una cuenta desactivada recibe 401', async () => {
    const response = await login(active.email)
    assert.equal(response.statusCode, 200, response.body)
    const [cookie] = String(response.headers['set-cookie']).split(';')

    await pool.query('UPDATE dentalv.accounts SET is_active = false WHERE id = $1', [active.id])
    assert.equal((await readSession(cookie)).statusCode, 401)
    await pool.query('UPDATE dentalv.accounts SET is_active = true WHERE id = $1', [active.id])
    assert.equal((await readSession(cookie)).statusCode, 200)

    await pool.query(`
      UPDATE dentalv.sessions SET created_at = now() - interval '9 hours', expires_at = now() - interval '1 hour'
      WHERE account_id = $1 AND revoked_at IS NULL
    `, [active.id])
    assert.equal((await readSession(cookie)).statusCode, 401)
  })
})
