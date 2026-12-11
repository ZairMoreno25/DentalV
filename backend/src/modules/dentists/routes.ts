import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify'
import type { Pool } from 'pg'
import { uuidPattern } from '../../validation.ts'
import { checkExpectedSite, requireOperatingContext, type OperatingRole } from '../auth/context.ts'
import { requireWebOrigin } from '../auth/session.ts'
import { dentistStatuses, dentistTextFields, isDentistStatus, parseDentistFields, type DentistStatus } from './input.ts'
import { createDentist, editDentist, findActiveDentistSummary, findDentistDetail, findDentistSite, linkDentistAccount, listDentistSites, searchDentists, setDentistSite } from './store.ts'

interface DentistRoutesOptions {
  pool: Pool
  webOrigin: string
}

interface DentistParams {
  dentistId: string
}

interface DentistSiteParams extends DentistParams {
  siteId: string
}

interface DentistSearchQuery {
  q?: string
  siteId?: string
  status?: DentistStatus
  limit?: number
  offset?: number
}

const administrators = ['administrator'] as const
const directoryRoles = ['administrator', 'receptionist'] as const
const odontologists = ['dentist'] as const
const uuid = { type: 'string', format: 'uuid' }
const dentistParams = { type: 'object', required: ['dentistId'], properties: { dentistId: uuid } }
const siteParams = { type: 'object', required: ['dentistId', 'siteId'], properties: { dentistId: uuid, siteId: uuid } }
const fixedFields = ['companyId', 'id', 'dentistId', 'siteId', 'createdAt', 'activeSites', 'siteAssignments', 'fullName', 'accountId', 'status']
const errors = {
  DENTIST_NOT_FOUND: { status: 404, message: 'Dentista no encontrado' },
  SITE_NOT_FOUND: { status: 404, message: 'Sede no encontrada' },
  ACCOUNT_NOT_FOUND: { status: 404, message: 'Cuenta no encontrada' },
  ASSIGNMENT_NOT_FOUND: { status: 404, message: 'Asignación no encontrada' },
  PROFILE_ALREADY_LINKED: { status: 409, message: 'El perfil ya tiene una cuenta vinculada' },
  ACCOUNT_ALREADY_LINKED: { status: 409, message: 'La cuenta ya está vinculada a otro perfil' },
  ACCOUNT_NOT_ELIGIBLE: { status: 409, message: 'La cuenta debe tener una membresía activa con rol de Odontología' },
  SITE_INACTIVE: { status: 409, message: 'La sede está inactiva' },
}

function sendProblem(reply: FastifyReply, problem: keyof typeof errors) {
  const { status, message } = errors[problem]
  return reply.code(status).send(status === 409 ? { code: problem, message } : { message })
}

function readWriteBody(request: FastifyRequest, reply: FastifyReply, allowed: readonly string[]) {
  const body = request.body
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    reply.code(400).send({ message: 'Envía los datos del dentista como JSON' })
    return
  }
  const fields = Object.keys(body)
  const disallowed = fields.filter(field => !allowed.includes(field))
  if (disallowed.some(field => fixedFields.includes(field))) {
    reply.code(403).send({ message: 'La solicitud incluye campos reservados para otra acción o fijados por el servidor' })
    return
  }
  if (disallowed.length || !fields.length) {
    reply.code(400).send({ message: 'Envía los campos admitidos para esta acción' })
    return
  }
  return body as Record<string, unknown>
}

export const dentistRoutes: FastifyPluginAsync<DentistRoutesOptions> = async (app, { pool, webOrigin }) => {
  const writeOptions = { onRequest: requireWebOrigin(webOrigin), bodyLimit: 8192 }
  app.addHook('onRequest', async (_request, reply) => {
    reply.header('Cache-Control', 'no-store')
  })

  async function requireDirectoryContext(request: FastifyRequest, reply: FastifyReply, roles: readonly OperatingRole[], writing = false) {
    const context = await requireOperatingContext(pool, request, reply, roles)
    if (context && checkExpectedSite(request, reply, context.siteId, writing)) return context
  }

  app.get<{ Querystring: DentistSearchQuery }>('/', {
    schema: {
      querystring: {
        type: 'object',
        properties: {
          q: { type: 'string' }, siteId: uuid, status: { type: 'string', enum: dentistStatuses },
          limit: { type: 'integer', minimum: 1, maximum: 100 },
          offset: { type: 'integer', minimum: 0, maximum: 2147483647 },
        },
        additionalProperties: false,
      },
    },
  }, async (request, reply) => {
    const context = await requireDirectoryContext(request, reply, directoryRoles)
    if (!context) return
    const { q, siteId, status = 'active', limit = 25, offset = 0 } = request.query
    if (status === 'inactive' && !context.roles.includes('administrator')) {
      return reply.code(403).send({ message: 'Se requiere Administración para consultar perfiles inactivos' })
    }
    if (q?.includes('\0')) return reply.code(400).send({ message: 'Indica una búsqueda válida' })
    if (siteId && !await findDentistSite(pool, context.companyId, siteId)) return sendProblem(reply, 'SITE_NOT_FOUND')
    const dentists = await searchDentists(pool, context.companyId, { q: q?.trim() || undefined, siteId, status, limit, offset })
    return { dentists, limit, offset }
  })

  app.get('/sites', async (request, reply) => {
    const context = await requireDirectoryContext(request, reply, directoryRoles)
    if (context) return { sites: await listDentistSites(pool, context.companyId) }
  })

  app.get('/me', async (request, reply) => {
    const context = await requireDirectoryContext(request, reply, odontologists)
    if (!context) return
    const dentist = await findDentistDetail(pool, context.companyId, context.accountId, true)
    return dentist ?? sendProblem(reply, 'DENTIST_NOT_FOUND')
  })

  app.get<{ Params: DentistParams }>('/:dentistId', { schema: { params: dentistParams } }, async (request, reply) => {
    const context = await requireDirectoryContext(request, reply, directoryRoles)
    if (!context) return
    const { dentistId } = request.params
    const dentist = context.roles.includes('administrator')
      ? await findDentistDetail(pool, context.companyId, dentistId)
      : await findActiveDentistSummary(pool, context.companyId, dentistId)
    return dentist ?? sendProblem(reply, 'DENTIST_NOT_FOUND')
  })

  app.post('/', writeOptions, async (request, reply) => {
    const context = await requireDirectoryContext(request, reply, administrators, true)
    if (!context) return
    const body = readWriteBody(request, reply, dentistTextFields)
    if (!body) return
    const { fields, fieldErrors } = parseDentistFields(body, true)
    if (Object.keys(fieldErrors).length) return reply.code(400).send({ message: 'Datos del dentista inválidos', fieldErrors })
    const dentist = await createDentist(pool, context.companyId, fields)
    return reply.code(201).send(dentist)
  })

  app.patch<{ Params: DentistParams }>('/:dentistId', { ...writeOptions, schema: { params: dentistParams } }, async (request, reply) => {
    const context = await requireDirectoryContext(request, reply, administrators, true)
    if (!context) return
    const body = readWriteBody(request, reply, [...dentistTextFields, 'status'])
    if (!body) return
    const { fields, fieldErrors } = parseDentistFields(body, false)
    if (Object.keys(fieldErrors).length) return reply.code(400).send({ message: 'Datos del dentista inválidos', fieldErrors })
    const dentist = await editDentist(pool, context.companyId, request.params.dentistId, fields)
    return dentist ?? sendProblem(reply, 'DENTIST_NOT_FOUND')
  })

  app.put<{ Params: DentistParams }>('/:dentistId/account', { ...writeOptions, schema: { params: dentistParams } }, async (request, reply) => {
    const context = await requireDirectoryContext(request, reply, administrators, true)
    if (!context) return
    const body = readWriteBody(request, reply, ['accountId'])
    if (!body) return
    if (typeof body.accountId !== 'string' || !uuidPattern.test(body.accountId)) {
      return reply.code(400).send({ message: 'Indica un UUID válido en accountId' })
    }
    const result = await linkDentistAccount(pool, context.companyId, request.params.dentistId, body.accountId.toLowerCase())
    return result.problem ? sendProblem(reply, result.problem) : result.dentist
  })

  app.put<{ Params: DentistSiteParams }>('/:dentistId/sites/:siteId', { ...writeOptions, schema: { params: siteParams } }, async (request, reply) => {
    const context = await requireDirectoryContext(request, reply, administrators, true)
    if (!context) return
    const body = readWriteBody(request, reply, ['status'])
    if (!body) return
    if (!isDentistStatus(body.status)) return reply.code(400).send({ message: 'Indica un estado válido para la asignación' })
    const { dentistId, siteId } = request.params
    const result = await setDentistSite(pool, context.companyId, dentistId, siteId, body.status)
    return result.problem ? sendProblem(reply, result.problem) : result.dentist
  })
}
