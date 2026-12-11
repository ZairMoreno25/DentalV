import { fileURLToPath } from 'node:url'
import { runner } from 'node-pg-migrate'
import { loadLocalDatabaseConfig } from '../src/db/config.ts'
import { createDatabasePool } from '../src/db/pool.ts'

const [action, target] = process.argv.slice(2)
if ((action !== 'check' && action !== 'migrate') || (target !== 'development' && target !== 'test')) {
  throw new Error('Expected check or migrate followed by development or test')
}

const { connectionString, databaseName } = loadLocalDatabaseConfig(process.env, target)

if (action === 'migrate') {
  await runner({
    databaseUrl: { connectionString, connectionTimeoutMillis: 5000 },
    dir: fileURLToPath(new URL('../db/migrations/', import.meta.url)),
    direction: 'up',
    migrationsTable: 'pgmigrations',
    checkOrder: true,
    singleTransaction: true,
  })
} else {
  const pool = createDatabasePool(connectionString)
  try {
    const { rows: [row] } = await pool.query<{ database_name: string }>(
      'SELECT current_database() AS database_name',
    )
    if (row?.database_name !== databaseName) {
      throw new Error(`Expected connection to ${databaseName}`)
    }
    console.log(`Connected to PostgreSQL database ${databaseName}`)
  } finally {
    await pool.end()
  }
}
