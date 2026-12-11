import assert from 'node:assert/strict'
import test from 'node:test'
import { loadLocalDatabaseConfig } from '../../src/db/config.ts'
import { createDatabasePool } from '../../src/db/pool.ts'

test('la base de pruebas contiene el esquema inicial y su migración', async (t) => {
  const { connectionString, databaseName } = loadLocalDatabaseConfig(process.env, 'test')
  const pool = createDatabasePool(connectionString)
  t.after(() => pool.end())

  const { rows: [row] } = await pool.query(`
    SELECT current_database() AS database_name,
           to_regnamespace('dentalv')::text AS schema_name,
           (SELECT count(*)::int FROM public.pgmigrations WHERE name = $1) AS migration_count
  `, ['1796947200000_create_dentalv_schema'])

  assert.deepEqual(row, { database_name: databaseName, schema_name: 'dentalv', migration_count: 1 })
})
