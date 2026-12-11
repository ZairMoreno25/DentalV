import type { FastifyReply, FastifyRequest } from 'fastify'
import type { Pool, PoolClient } from 'pg'
import { uuidPattern } from '../../validation.ts'
import { activeSessionSql, readSessionDigest } from './session.ts'

export const operatingRoles = ['administrator', 'dentist', 'receptionist'] as const
export type OperatingRole = typeof operatingRoles[number]

interface ContextSelection {
  companyId: string
  siteId: string
}

interface OperatingContext extends ContextSelection {
  companyName: string
  siteName: string
  roles: OperatingRole[]
}

const authorizedContextsSql = `
  WITH active_session AS (${activeSessionSql}), authorized_contexts AS (
    SELECT company.id AS "companyId", company.name AS "companyName",
           site.id AS "siteId", site.name AS "siteName", grants.roles
    FROM active_session AS session
    JOIN dentalv.memberships AS membership ON membership.account_id = session.account_id AND membership.is_active
    JOIN dentalv.companies AS company ON company.id = membership.company_id AND company.is_active
    JOIN dentalv.sites AS site ON site.company_id = company.id AND site.is_active
    LEFT JOIN dentalv.site_assignments AS assignment ON assignment.company_id = company.id
      AND assignment.account_id = session.account_id AND assignment.site_id = site.id AND assignment.is_active
    LEFT JOIN dentalv.dentists AS professional ON professional.company_id = company.id
      AND professional.account_id = session.account_id
    LEFT JOIN dentalv.dentist_site_assignments AS professional_site ON professional_site.company_id = company.id
      AND professional_site.dentist_id = professional.id AND professional_site.site_id = site.id
      AND professional_site.status = 'active'
    CROSS JOIN LATERAL (
      SELECT array_agg(company_role.role_code ORDER BY company_role.role_code) AS roles
      FROM dentalv.membership_roles AS company_role
      WHERE company_role.company_id = company.id AND company_role.account_id = session.account_id
        AND (
          company_role.role_code = 'administrator'
          OR (assignment.site_id IS NOT NULL AND company_role.role_code = 'receptionist')
          OR (assignment.site_id IS NOT NULL AND company_role.role_code = 'dentist'
            AND (professional.id IS NULL OR (professional.status = 'active' AND professional_site.site_id IS NOT NULL)))
        )
      HAVING count(*) > 0
    ) AS grants
  )
`

export async function listContexts(pool: Pool, digest: Buffer) {
  const { rows: [result] } = await pool.query<{ contexts: OperatingContext[] }>(`
    ${authorizedContextsSql}
    SELECT COALESCE((
      SELECT jsonb_agg(to_jsonb(context) ORDER BY context."companyName", context."siteName", context."siteId")
      FROM authorized_contexts AS context
    ), '[]'::jsonb) AS contexts
    FROM active_session
  `, [digest])
  return result
}

export async function selectContext(pool: Pool, digest: Buffer, selection: ContextSelection) {
  const { rows: [result] } = await pool.query<{ context: OperatingContext | null }>(`
    ${authorizedContextsSql}, selected AS (
      UPDATE dentalv.sessions AS session
      SET company_id = context."companyId", site_id = context."siteId"
      FROM active_session AS active, authorized_contexts AS context
      WHERE session.id = active.session_id AND session.revoked_at IS NULL AND session.expires_at > now()
        AND context."companyId" = $2 AND context."siteId" = $3
      RETURNING to_jsonb(context) AS context
    )
    SELECT (SELECT context FROM selected) AS context FROM active_session
  `, [digest, selection.companyId, selection.siteId])
  return result
}

export async function requireOperatingContext(
  database: Pool | PoolClient,
  request: FastifyRequest,
  reply: FastifyReply,
  allowedRoles: readonly OperatingRole[] = operatingRoles,
) {
  const digest = readSessionDigest(request)
  if (!digest) {
    reply.code(401).send({ message: 'Sesión inválida' })
    return
  }

  const { rows: [result] } = await database.query<{ accountId: string; context: OperatingContext | null }>(`
    ${authorizedContextsSql}
    SELECT session.account_id AS "accountId", (
      SELECT to_jsonb(context) FROM authorized_contexts AS context
      WHERE context."companyId" = session.company_id AND context."siteId" = session.site_id
    ) AS context
    FROM active_session AS session
  `, [digest])
  if (!result) {
    reply.code(401).send({ message: 'Sesión inválida' })
    return
  }
  if (!result.context?.roles.some(role => allowedRoles.includes(role))) {
    reply.code(403).send({ message: 'Contexto o rol no autorizado' })
    return
  }

  return { ...result.context, accountId: result.accountId }
}

export function checkExpectedSite(request: FastifyRequest, reply: FastifyReply, siteId: string, required = false) {
  const expectedSite = request.headers['x-dentalv-expected-site']
  if (required && (typeof expectedSite !== 'string' || !uuidPattern.test(expectedSite))) {
    reply.code(400).send({ message: 'Indica un UUID válido en X-DentalV-Expected-Site' })
    return false
  }
  if (expectedSite !== undefined && (typeof expectedSite !== 'string' || expectedSite.toLowerCase() !== siteId)) {
    reply.code(403).send({ message: 'La sede de operación cambió. Revisa la sede activa antes de continuar.' })
    return false
  }
  return true
}
