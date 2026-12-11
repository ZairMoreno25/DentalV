import type { Pool, PoolClient } from 'pg'
import { withTransaction } from '../../db/pool.ts'
import type { OperatingRole } from '../auth/context.ts'

interface CompanyUser {
  id: string
  email: string
  name: string
  accountActive: boolean
  membershipActive: boolean
  roles: string[]
}

interface NewUser {
  email: string
  name: string
  passwordHash: string
  roles: OperatingRole[]
}

type MembershipChange = { roles: OperatingRole[] } | { isActive: boolean }

const companyUsersSql = `
  SELECT account.id, account.email, account.name, account.is_active AS "accountActive",
         membership.is_active AS "membershipActive",
         ARRAY(
           SELECT company_role.role_code FROM dentalv.membership_roles AS company_role
           WHERE company_role.company_id = membership.company_id AND company_role.account_id = membership.account_id
           ORDER BY company_role.role_code
         ) AS roles
  FROM dentalv.memberships AS membership
  JOIN dentalv.accounts AS account ON account.id = membership.account_id
  WHERE membership.company_id = $1
`

export async function listCompanyUsers(pool: Pool, companyId: string, limit: number, offset: number) {
  const { rows } = await pool.query<CompanyUser>(`
    ${companyUsersSql} ORDER BY lower(account.name), account.id LIMIT $2 OFFSET $3
  `, [companyId, limit, offset])
  return rows
}

export async function findCompanyUser(database: Pool | PoolClient, companyId: string, accountId: string) {
  const { rows: [user] } = await database.query<CompanyUser>(`
    ${companyUsersSql} AND account.id = $2
  `, [companyId, accountId])
  return user
}

async function grantRoles(client: PoolClient, companyId: string, accountId: string, roles: OperatingRole[]) {
  await client.query(`
    INSERT INTO dentalv.membership_roles (company_id, account_id, role_code)
    SELECT $1, $2, role_code FROM unnest($3::text[]) AS role_code
    ON CONFLICT (company_id, account_id, role_code) DO NOTHING
  `, [companyId, accountId, roles])
}

export async function createCompanyUser(pool: Pool, companyId: string, user: NewUser) {
  return withTransaction(pool, async (client) => {
    const { rows: [account] } = await client.query<{ id: string }>(`
      INSERT INTO dentalv.accounts (email, name) VALUES ($1, $2)
      ON CONFLICT (lower(email)) DO NOTHING
      RETURNING id
    `, [user.email, user.name])
    if (!account) return undefined

    await client.query('INSERT INTO dentalv.account_credentials (account_id, password_hash) VALUES ($1, $2)', [
      account.id, user.passwordHash,
    ])
    await client.query('INSERT INTO dentalv.memberships (company_id, account_id) VALUES ($1, $2)', [companyId, account.id])
    await grantRoles(client, companyId, account.id, user.roles)
    return findCompanyUser(client, companyId, account.id)
  })
}

export async function updateCompanyMembership(pool: Pool, companyId: string, accountId: string, change: MembershipChange) {
  return withTransaction(pool, async (client) => {
    const target = [companyId, accountId]
    const { rowCount } = await client.query(`
      SELECT 1 FROM dentalv.memberships WHERE company_id = $1 AND account_id = $2 FOR UPDATE
    `, target)
    if (!rowCount) return undefined

    if ('roles' in change) {
      await grantRoles(client, companyId, accountId, change.roles)
      await client.query(`
        DELETE FROM dentalv.membership_roles
        WHERE company_id = $1 AND account_id = $2 AND role_code <> ALL($3::text[])
      `, [...target, change.roles])
    } else {
      await client.query(`
        UPDATE dentalv.memberships SET is_active = $3 WHERE company_id = $1 AND account_id = $2
      `, [...target, change.isActive])
    }

    return findCompanyUser(client, companyId, accountId)
  })
}
