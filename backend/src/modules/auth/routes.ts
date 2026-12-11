import { randomBytes } from 'node:crypto'
import rateLimit from '@fastify/rate-limit'
import type { FastifyPluginAsync } from 'fastify'
import type { Pool } from 'pg'
import { verifyPassword } from '../../auth/password.ts'
import { contextRoutes } from './context-routes.ts'
import { activeSessionSql, digestToken, readSessionDigest, requireWebOrigin, sessionCookieName } from './session.ts'

interface AuthOptions {
  pool: Pool
  webOrigin: string
  secureCookie: boolean
}

interface LoginBody {
  email: string
  password: string
}

interface Account {
  id: string
  email: string
  name: string
}

interface LoginAccount extends Account {
  is_active: boolean
  password_hash: string | null
}

interface SessionAccount extends Account {
  expires_at: Date
}

const sessionResponse = {
  type: 'object',
  required: ['account', 'expiresAt'],
  properties: {
    account: {
      type: 'object',
      required: ['id', 'email', 'name'],
      properties: { id: { type: 'string' }, email: { type: 'string' }, name: { type: 'string' } },
    },
    expiresAt: { type: 'string' },
  },
}
const unauthorizedResponse = {
  type: 'object',
  required: ['message'],
  properties: { message: { type: 'string' } },
}

function sessionPayload(account: Account, expiresAt: Date) {
  return { account: { id: account.id, email: account.email, name: account.name }, expiresAt: expiresAt.toISOString() }
}

export const authRoutes: FastifyPluginAsync<AuthOptions> = async (app, options) => {
  await app.register(rateLimit, { global: false })

  const { pool } = options
  app.addHook('onRequest', async (_request, reply) => {
    reply.header('Cache-Control', 'no-store')
  })

  const cookieOptions = { httpOnly: true, sameSite: 'lax' as const, secure: options.secureCookie, path: '/' }

  const checkOrigin = requireWebOrigin(options.webOrigin)

  app.post<{ Body: LoginBody }>('/login', {
    bodyLimit: 4096,
    onRequest: checkOrigin,
    config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    schema: {
      body: {
        type: 'object',
        required: ['email', 'password'],
        properties: {
          email: { type: 'string', minLength: 1, maxLength: 254 },
          password: { type: 'string', minLength: 1, maxLength: 1024 },
        },
        additionalProperties: false,
      },
      response: { 200: sessionResponse, 401: unauthorizedResponse },
    },
  }, async (request, reply) => {
    const { email, password } = request.body
    if (Buffer.byteLength(password) > 1024) {
      return reply.code(400).send({ message: 'La contraseña excede el tamaño permitido' })
    }

    const { rows: [account] } = await pool.query<LoginAccount>(`
      SELECT account.id, account.email, account.name, account.is_active, credential.password_hash
      FROM dentalv.accounts AS account
      LEFT JOIN dentalv.account_credentials AS credential ON credential.account_id = account.id
      WHERE lower(account.email) = lower($1)
    `, [email.trim()])
    const valid = await verifyPassword(password, account?.password_hash)
    if (!account?.is_active || !valid) {
      return reply.code(401).send({ message: 'Credenciales inválidas' })
    }

    const token = randomBytes(32)
    const { rows: [session] } = await pool.query<{ expires_at: Date }>(`
      INSERT INTO dentalv.sessions (account_id, token_digest)
      SELECT id, $2 FROM dentalv.accounts WHERE id = $1 AND is_active
      RETURNING expires_at
    `, [account.id, digestToken(token)])
    if (!session) return reply.code(401).send({ message: 'Credenciales inválidas' })

    reply.setCookie(sessionCookieName, token.toString('base64url'), { ...cookieOptions, expires: session.expires_at })
    return sessionPayload(account, session.expires_at)
  })

  app.get('/session', { schema: { response: { 200: sessionResponse, 401: unauthorizedResponse } } }, async (request, reply) => {
    const digest = readSessionDigest(request)
    if (!digest) return reply.code(401).send({ message: 'Sesión inválida' })

    const { rows: [session] } = await pool.query<SessionAccount>(`
      SELECT active.account_id AS id, active.email, active.name, active.expires_at
      FROM (${activeSessionSql}) AS active
    `, [digest])
    if (!session) return reply.code(401).send({ message: 'Sesión inválida' })

    return sessionPayload(session, session.expires_at)
  })

  app.post('/logout', { onRequest: checkOrigin }, async (request, reply) => {
    const digest = readSessionDigest(request)
    if (digest) {
      await pool.query(`
        UPDATE dentalv.sessions SET revoked_at = now()
        WHERE token_digest = $1 AND revoked_at IS NULL AND expires_at > now()
      `, [digest])
    }

    return reply.clearCookie(sessionCookieName, cookieOptions).code(204).send()
  })

  await app.register(contextRoutes, { pool, webOrigin: options.webOrigin })
}
