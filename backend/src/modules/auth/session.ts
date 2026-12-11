import { createHash } from 'node:crypto'
import type { FastifyReply, FastifyRequest } from 'fastify'

export const sessionCookieName = 'dentalv_session'

export const activeSessionSql = `
  SELECT session.id AS session_id, session.account_id, session.company_id, session.site_id,
         session.expires_at, account.email, account.name
  FROM dentalv.sessions AS session
  JOIN dentalv.accounts AS account ON account.id = session.account_id
  WHERE session.token_digest = $1 AND session.revoked_at IS NULL
    AND session.expires_at > now() AND account.is_active
`

export function digestToken(bytes: Buffer) {
  return createHash('sha256').update(bytes).digest()
}

export function readSessionDigest(request: FastifyRequest) {
  const token = request.cookies[sessionCookieName]
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return undefined

  const bytes = Buffer.from(token, 'base64url')
  if (bytes.toString('base64url') === token) return digestToken(bytes)
}

export function requireWebOrigin(webOrigin: string) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    if (request.headers.origin !== webOrigin) {
      return reply.code(403).send({ message: 'Origen no autorizado' })
    }
  }
}
