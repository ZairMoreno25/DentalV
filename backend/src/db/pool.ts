import { Pool, type PoolClient } from 'pg'

export function createDatabasePool(connectionString: string) {
  return new Pool({ connectionString, connectionTimeoutMillis: 5000 })
}

export async function withTransaction<T>(pool: Pool, work: (client: PoolClient) => Promise<T>) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await work(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}
