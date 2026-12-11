import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify'
import type { Pool, PoolClient } from 'pg'
import { withTransaction } from '../../db/pool.ts'
import { checkExpectedSite, requireOperatingContext, type OperatingRole } from '../auth/context.ts'
import { requireWebOrigin } from '../auth/session.ts'
import { parsePatientEdit, parsePatientRegistration, patientFields } from './input.ts'
import { applyPatientChange, findPatient, findPossibleDuplicates, insertPatient, lockPatientName, searchPatients, type PatientStatus } from './store.ts'

interface PatientRoutesOptions {
  pool: Pool
  webOrigin: string
}

interface PatientSearchQuery {
  q: string
  limit?: number
  offset?: number
  status?: PatientStatus
}

interface PatientParams {
  patientId: string
}

const patientParams = {
  type: 'object',
  required: ['patientId'],
  properties: { patientId: { type: 'string', format: 'uuid' } },
}
const patientRoles = ['administrator', 'receptionist'] as const
const administrator = ['administrator'] as const
const scopeFields = ['companyId', 'siteId', 'registrationSiteId', 'createdByAccountId']
const patientOriginFields = [...scopeFields, 'id', 'registrationSite', 'createdAt']
const patientNotFound = { message: 'Paciente no encontrado' }

export const patientRoutes: FastifyPluginAsync<PatientRoutesOptions> = async (app, { pool, webOrigin }) => {
  const checkOrigin = requireWebOrigin(webOrigin)
  app.addHook('onRequest', async (_request, reply) => {
    reply.header('Cache-Control', 'no-store')
  })

  async function requirePatientContext(
    request: FastifyRequest,
    reply: FastifyReply,
    database: Pool | PoolClient = pool,
    { roles = patientRoles, expectedSiteRequired = false }: { roles?: readonly OperatingRole[]; expectedSiteRequired?: boolean } = {},
  ) {
    const context = await requireOperatingContext(database, request, reply, roles)
    if (!context) return
    if (checkExpectedSite(request, reply, context.siteId, expectedSiteRequired)) return context
  }

  app.get<{ Querystring: PatientSearchQuery }>('/', {
    schema: {
      querystring: {
        type: 'object',
        required: ['q'],
        properties: {
          q: { type: 'string', minLength: 1 },
          limit: { type: 'integer', minimum: 1, maximum: 100 },
          offset: { type: 'integer', minimum: 0, maximum: 2147483647 },
          status: { type: 'string', enum: ['active', 'inactive'] },
        },
        additionalProperties: false,
      },
    },
  }, async (request, reply) => {
    const context = await requirePatientContext(request, reply)
    if (!context) return

    const { q, limit = 25, offset = 0, status = 'active' } = request.query
    const term = q.trim().replace(/\s+/gu, ' ')
    if (!term) return reply.code(400).send({ message: 'Indica un nombre o identificador para buscar' })
    const patients = await searchPatients(pool, context.companyId, term, limit, offset, status)
    return { patients, limit, offset }
  })

  app.post('/', { onRequest: checkOrigin, bodyLimit: 16384 }, async (request, reply) => {
    const context = await requirePatientContext(request, reply)
    if (!context) return

    const body = request.body
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      return reply.code(400).send({
        message: 'Datos del paciente inválidos',
        fieldErrors: { body: 'Envía los datos del paciente como JSON' },
      })
    }
    if (scopeFields.some(field => Object.hasOwn(body, field))) {
      return reply.code(403).send({ message: 'La empresa y la sede de alta se toman de la sesión autorizada' })
    }
    const parsed = parsePatientRegistration(body as Record<string, unknown>)
    if (!parsed.input) return reply.code(400).send({ message: 'Datos del paciente inválidos', fieldErrors: parsed.fieldErrors })
    const input = parsed.input

    const result = await withTransaction(pool, async (client) => {
      await lockPatientName(client, context.companyId, input)
      const current = await requirePatientContext(request, reply, client)
      if (!current) return
      if (current.companyId !== context.companyId || current.siteId !== context.siteId || current.accountId !== context.accountId) {
        reply.code(403).send({ message: 'El contexto de operación cambió' })
        return
      }

      const candidates = await findPossibleDuplicates(client, current.companyId, input)
      const reviewed = new Set(input.confirmDistinctFrom)
      if (reviewed.size !== candidates.length || candidates.some(candidate => !reviewed.has(candidate.id))) {
        return { candidates }
      }
      return { patient: await insertPatient(client, current, input, candidates.length > 0) }
    })
    if (!result) return
    if ('candidates' in result) {
      return reply.code(409).send({ code: 'POSSIBLE_DUPLICATE', candidates: result.candidates })
    }
    return reply.code(201).send(result.patient)
  })

  app.get<{ Params: PatientParams }>('/:patientId', { schema: { params: patientParams } }, async (request, reply) => {
    const context = await requirePatientContext(request, reply)
    if (!context) return

    const patient = await findPatient(pool, context.companyId, request.params.patientId)
    if (!patient) return reply.code(404).send(patientNotFound)
    return patient
  })

  async function mutatePatient(request: FastifyRequest<{ Params: PatientParams }>, reply: FastifyReply, action: 'edit' | 'inactivate') {
    const permissions = { roles: action === 'inactivate' ? administrator : patientRoles, expectedSiteRequired: true }
    const initial = await requirePatientContext(request, reply, pool, permissions)
    if (!initial) return

    if (typeof request.body !== 'object' || request.body === null || Array.isArray(request.body)) {
      return reply.code(400).send({ message: 'Envía los datos del paciente como JSON' })
    }
    const body = request.body as Record<string, unknown>
    if (patientOriginFields.some(field => Object.hasOwn(body, field))) {
      return reply.code(403).send({ message: 'Los datos del alta original son fijos' })
    }
    const { version } = body
    if (typeof version !== 'number' || !Number.isInteger(version) || version < 1 || version > 2147483647) {
      return reply.code(400).send({ message: 'Indica una versión válida de la ficha' })
    }
    const fields = Object.keys(body).filter(field => field !== 'version')
    const editableFields: readonly string[] = patientFields
    if (action === 'edit' ? !fields.length || fields.some(field => !editableFields.includes(field)) : fields.length > 0) {
      return reply.code(400).send({ message: 'Envía únicamente los campos admitidos para esta acción' })
    }

    const { patientId } = request.params
    const result = await withTransaction(pool, async client => {
      const patient = await findPatient(client, initial.companyId, patientId, true)
      const context = await requirePatientContext(request, reply, client, permissions)
      if (!context) return
      if (!patient) return { statusCode: 404, body: patientNotFound }

      if (patient.status === 'inactive') {
        if (action === 'inactivate') return { patient }
        return { statusCode: 409, body: { code: 'PATIENT_INACTIVE', message: 'La ficha está inactiva' } }
      }
      if (patient.version !== version) {
        return { statusCode: 409, body: {
          code: 'PATIENT_VERSION_CONFLICT', message: 'La ficha cambió. Revísala antes de guardar.', currentVersion: patient.version,
        } }
      }
      if (action === 'inactivate') return { patient: await applyPatientChange(client, context, patient.id, { action }) }

      const { input, fieldErrors } = parsePatientEdit(body, patient)
      if (!input) return { statusCode: 400, body: { message: 'Datos del paciente inválidos', fieldErrors } }
      const changedFields = patientFields.filter(field => patient[field] !== input[field])
      if (!changedFields.length) return { patient }

      if (changedFields.some(field => field === 'givenNames' || field === 'firstLastName' || field === 'birthDate')) {
        await lockPatientName(client, context.companyId, input)
        if (!await requirePatientContext(request, reply, client, permissions)) return
        const candidates = await findPossibleDuplicates(client, context.companyId, input, patient.id)
        if (candidates.length) {
          return { statusCode: 409, body: { code: 'POSSIBLE_DUPLICATE', message: 'Revisa las fichas coincidentes', candidates } }
        }
      }

      return { patient: await applyPatientChange(client, context, patient.id, { action, fields: input, changedFields }) }
    })
    if (!result) return
    if (result.statusCode !== undefined) return reply.code(result.statusCode).send(result.body)
    return result.patient
  }

  const mutationOptions = { onRequest: checkOrigin, bodyLimit: 16384, schema: { params: patientParams } }
  app.patch<{ Params: PatientParams }>('/:patientId', mutationOptions, (request, reply) => mutatePatient(request, reply, 'edit'))
  app.post<{ Params: PatientParams }>('/:patientId/inactivate', mutationOptions, (request, reply) => mutatePatient(request, reply, 'inactivate'))
}
