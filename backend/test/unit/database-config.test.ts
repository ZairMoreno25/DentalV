import assert from 'node:assert/strict'
import test from 'node:test'
import { loadLocalDatabaseConfig } from '../../src/db/config.ts'

const testEnv = {
  NODE_ENV: 'test',
  POSTGRES_DB: 'dentalv_test',
  POSTGRES_PORT: '5433',
  DATABASE_URL: 'postgresql://example:local-only@127.0.0.1:5433/dentalv_test',
}

test('acepta la base y el puerto de pruebas', () => {
  assert.equal(loadLocalDatabaseConfig(testEnv, 'test').databaseName, 'dentalv_test')
})

test('rechaza la URL de desarrollo en un comando de pruebas', () => {
  const env = {
    ...testEnv,
    DATABASE_URL: 'postgresql://example:local-only@127.0.0.1:5432/dentalv_dev',
  }

  assert.throws(() => loadLocalDatabaseConfig(env, 'test'), /DATABASE_URL must point to dentalv_test/)
})

test('rechaza parámetros que puedan cambiar el destino de la conexión', () => {
  const env = { ...testEnv, DATABASE_URL: `${testEnv.DATABASE_URL}?host=other-host` }

  assert.throws(() => loadLocalDatabaseConfig(env, 'test'), /DATABASE_URL must point to dentalv_test/)
})
