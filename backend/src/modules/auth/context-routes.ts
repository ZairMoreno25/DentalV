import type { FastifyPluginAsync } from 'fastify'
import type { Pool } from 'pg'
import { listContexts, requireOperatingContext, selectContext } from './context.ts'
import { readSessionDigest, requireWebOrigin } from './session.ts'

interface ContextOptions {
  pool: Pool
  webOrigin: string
}

interface SelectionBody {
  companyId: string
  siteId: string
}

export const contextRoutes: FastifyPluginAsync<ContextOptions> = async (app, { pool, webOrigin }) => {
  app.get('/contexts', async (request, reply) => {
    const digest = readSessionDigest(request)
    const result = digest && await listContexts(pool, digest)
    if (!result) return reply.code(401).send({ message: 'Sesión inválida' })

    return result
  })

  app.get('/context', async (request, reply) => {
    const context = await requireOperatingContext(pool, request, reply)
    if (!context) return
    const { accountId: _accountId, ...visibleContext } = context
    return visibleContext
  })

  app.post<{ Body: SelectionBody }>('/context', {
    onRequest: requireWebOrigin(webOrigin),
    schema: {
      body: {
        type: 'object',
        required: ['companyId', 'siteId'],
        properties: {
          companyId: { type: 'string', format: 'uuid' },
          siteId: { type: 'string', format: 'uuid' },
        },
        additionalProperties: false,
      },
    },
  }, async (request, reply) => {
    const digest = readSessionDigest(request)
    const result = digest && await selectContext(pool, digest, request.body)
    if (!result) return reply.code(401).send({ message: 'Sesión inválida' })
    if (!result.context) return reply.code(403).send({ message: 'Empresa o sede no autorizada' })

    return result.context
  })
}
