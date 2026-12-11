const databaseNames = {
  development: 'dentalv_dev',
  test: 'dentalv_test',
} as const

export function loadLocalDatabaseConfig(env: NodeJS.ProcessEnv, target: keyof typeof databaseNames) {
  const databaseName = databaseNames[target]

  if (env.NODE_ENV !== target) {
    throw new Error(`NODE_ENV must be ${target}`)
  }

  if (env.POSTGRES_DB !== databaseName) {
    throw new Error(`POSTGRES_DB must be ${databaseName}`)
  }

  const url = URL.parse(env.DATABASE_URL ?? '')
  if (
    !url || url.protocol !== 'postgresql:' || url.hostname !== '127.0.0.1' ||
    !url.port || url.port === '0' || url.port !== env.POSTGRES_PORT ||
    url.pathname !== `/${databaseName}` || url.search || url.hash
  ) {
    throw new Error(`DATABASE_URL must point to ${databaseName} at 127.0.0.1 on POSTGRES_PORT`)
  }

  return { connectionString: url.href, databaseName }
}
