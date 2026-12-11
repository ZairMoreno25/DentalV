import { readFile } from 'node:fs/promises'
import { hashPassword, isValidNewPassword } from '../src/auth/password.ts'
import { loadLocalDatabaseConfig } from '../src/db/config.ts'
import { createDatabasePool } from '../src/db/pool.ts'

const [target, mode] = process.argv.slice(2)
if (target !== 'development' && target !== 'test') {
  throw new Error('Expected development or test for the demo seed')
}
if (mode !== undefined && (mode !== '--credentials' || target !== 'test')) {
  throw new Error('--credentials is only available for the test database')
}

const { connectionString, databaseName } = loadLocalDatabaseConfig(process.env, target)
const password = mode === '--credentials' ? (process.env.DENTALV_DEMO_PASSWORD ?? '') : undefined
if (password !== undefined && !isValidNewPassword(password)) {
  throw new Error('DENTALV_DEMO_PASSWORD must contain at least 16 characters and at most 1024 UTF-8 bytes')
}
const sql = await readFile(new URL('../db/seed/demo.sql', import.meta.url), 'utf8')
const pool = createDatabasePool(connectionString)

try {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query(sql)
    if (password !== undefined) {
      const { rows } = await client.query<{ id: string }>(`
        SELECT account.id
        FROM pg_temp.demo_accounts AS fixture
        JOIN dentalv.accounts AS account ON lower(account.email) = fixture.email
        LEFT JOIN dentalv.account_credentials AS credential ON credential.account_id = account.id
        WHERE credential.account_id IS NULL
        ORDER BY account.id
      `)
      for (const { id } of rows) {
        await client.query(`
          INSERT INTO dentalv.account_credentials (account_id, password_hash) VALUES ($1, $2)
          ON CONFLICT (account_id) DO NOTHING
        `, [id, await hashPassword(password)])
      }
    }
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
} finally {
  await pool.end()
}

console.log(`Demo companies and accounts available in ${databaseName}`)
if (password !== undefined) console.log('Demo credentials available in the test database')
