import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import test from 'node:test'
import { loadLocalDatabaseConfig } from '../../src/db/config.ts'
import { createDatabasePool } from '../../src/db/pool.ts'

test('las sesiones tienen una huella única, caducidad y revocación', async () => {
  const { connectionString } = loadLocalDatabaseConfig(process.env, 'test')
  const pool = createDatabasePool(connectionString)
  try {
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const email = `${randomUUID()}@example.test`
      const { rows: [account] } = await client.query<{ id: string }>(`
        INSERT INTO dentalv.accounts (email, name) VALUES ($1, 'Cuenta de prueba') RETURNING id
      `, [email])

      const tokenDigest = createHash('sha256').update(randomBytes(32)).digest()
      const insertSession = `
        INSERT INTO dentalv.sessions (account_id, token_digest) VALUES ($1, $2)
        RETURNING id, company_id, site_id, revoked_at,
                  extract(epoch FROM expires_at - created_at)::int AS lifetime_seconds
      `
      const { rows: [session] } = await client.query(insertSession, [account.id, tokenDigest])
      assert.equal(session.lifetime_seconds, 8 * 60 * 60)
      assert.equal(session.company_id, null)
      assert.equal(session.site_id, null)
      assert.equal(session.revoked_at, null)

      const { rows: [revoked] } = await client.query(`
        UPDATE dentalv.sessions SET revoked_at = now() WHERE id = $1 RETURNING revoked_at
      `, [session.id])
      assert.ok(revoked.revoked_at instanceof Date)
      await assert.rejects(client.query(insertSession, [account.id, tokenDigest]), { code: '23505' })
    } finally {
      await client.query('ROLLBACK').finally(() => client.release())
    }
  } finally {
    await pool.end()
  }
})
