import type { FastifyPluginAsync } from 'fastify'
import type { Pool } from 'pg'
import { hashPassword, isValidNewPassword } from '../../auth/password.ts'
import { operatingRoles, requireOperatingContext, type OperatingRole } from '../auth/context.ts'
import { requireWebOrigin } from '../auth/session.ts'
import { createCompanyUser, findCompanyUser, listCompanyUsers, updateCompanyMembership } from './store.ts'

interface UsersOptions {
  pool: Pool
  webOrigin: string
}

interface UserParams {
  accountId: string
}

interface UserListQuery {
  limit?: number
  offset?: number
}

interface UserRoles {
  roles: OperatingRole[]
}

interface NewUserBody extends UserRoles {
  email: string
  name: string
  password: string
}

const accountParams = {
  type: 'object',
  required: ['accountId'],
  properties: { accountId: { type: 'string', format: 'uuid' } },
}
const roleList = {
  type: 'array',
  uniqueItems: true,
  minItems: 1,
  maxItems: operatingRoles.length,
  items: { type: 'string', enum: operatingRoles },
}
const userResponse = {
  type: 'object',
  required: ['id', 'email', 'name', 'accountActive', 'membershipActive', 'roles'],
  properties: {
    id: { type: 'string' },
    email: { type: 'string' },
    name: { type: 'string' },
    accountActive: { type: 'boolean' },
    membershipActive: { type: 'boolean' },
    roles: { type: 'array', items: { type: 'string' } },
  },
}
const notFoundResponse = {
  type: 'object',
  required: ['message'],
  properties: { message: { type: 'string' } },
}
const administrator = ['administrator'] as const

export const userRoutes: FastifyPluginAsync<UsersOptions> = async (app, { pool, webOrigin }) => {
  const checkOrigin = requireWebOrigin(webOrigin)
  app.addHook('onRequest', async (_request, reply) => {
    reply.header('Cache-Control', 'no-store')
  })

  app.get<{ Querystring: UserListQuery }>('/', {
    schema: {
      querystring: {
        type: 'object',
        properties: {
          limit: { type: 'integer', minimum: 1, maximum: 100 },
          offset: { type: 'integer', minimum: 0, maximum: 2147483647 },
        },
        additionalProperties: false,
      },
      response: {
        200: {
          type: 'object',
          required: ['users', 'limit', 'offset'],
          properties: {
            users: { type: 'array', items: userResponse },
            limit: { type: 'integer' },
            offset: { type: 'integer' },
          },
        },
      },
    },
  }, async (request, reply) => {
    const context = await requireOperatingContext(pool, request, reply, administrator)
    if (!context) return

    const { limit = 25, offset = 0 } = request.query
    return { users: await listCompanyUsers(pool, context.companyId, limit, offset), limit, offset }
  })

  app.get<{ Params: UserParams }>('/:accountId', {
    schema: { params: accountParams, response: { 200: userResponse, 404: notFoundResponse } },
  }, async (request, reply) => {
    const context = await requireOperatingContext(pool, request, reply, administrator)
    if (!context) return

    const user = await findCompanyUser(pool, context.companyId, request.params.accountId)
    if (!user) return reply.code(404).send({ message: 'Usuario no encontrado' })
    return user
  })

  app.post<{ Body: NewUserBody }>('/', {
    bodyLimit: 8192,
    onRequest: checkOrigin,
    schema: {
      body: {
        type: 'object',
        required: ['email', 'name', 'password', 'roles'],
        properties: {
          email: { type: 'string', format: 'email', maxLength: 254 },
          name: { type: 'string', minLength: 1, maxLength: 120 },
          password: { type: 'string', minLength: 16, maxLength: 1024 },
          roles: roleList,
        },
        additionalProperties: false,
      },
      response: { 201: userResponse },
    },
  }, async (request, reply) => {
    const context = await requireOperatingContext(pool, request, reply, administrator)
    if (!context) return

    const { email, name, password, roles } = request.body
    if (!name.trim()) return reply.code(400).send({ message: 'El nombre es obligatorio' })
    if (!isValidNewPassword(password)) {
      return reply.code(400).send({ message: 'La contraseña debe tener al menos 16 caracteres y hasta 1024 bytes' })
    }

    const user = await createCompanyUser(pool, context.companyId, {
      email: email.toLowerCase(), name: name.trim(), passwordHash: await hashPassword(password), roles,
    })
    if (!user) return reply.code(409).send({ message: 'No se pudo completar el alta con ese correo' })
    return reply.code(201).send(user)
  })

  app.put<{ Params: UserParams; Body: UserRoles }>('/:accountId/roles', {
    onRequest: checkOrigin,
    schema: {
      params: accountParams,
      body: { type: 'object', required: ['roles'], properties: { roles: roleList }, additionalProperties: false },
      response: { 200: userResponse, 404: notFoundResponse },
    },
  }, async (request, reply) => {
    const context = await requireOperatingContext(pool, request, reply, administrator)
    if (!context) return

    const user = await updateCompanyMembership(pool, context.companyId, request.params.accountId, { roles: request.body.roles })
    if (!user) return reply.code(404).send({ message: 'Usuario no encontrado' })
    return user
  })

  app.patch<{ Params: UserParams; Body: { isActive: boolean } }>('/:accountId/membership', {
    onRequest: checkOrigin,
    schema: {
      params: accountParams,
      body: {
        type: 'object', required: ['isActive'], properties: { isActive: { type: 'boolean' } }, additionalProperties: false,
      },
      response: { 200: userResponse, 404: notFoundResponse },
    },
  }, async (request, reply) => {
    const context = await requireOperatingContext(pool, request, reply, administrator)
    if (!context) return

    const user = await updateCompanyMembership(pool, context.companyId, request.params.accountId, { isActive: request.body.isActive })
    if (!user) return reply.code(404).send({ message: 'Usuario no encontrado' })
    return user
  })
}
