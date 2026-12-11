export function loadConfig(env: NodeJS.ProcessEnv) {
  const host = (env.API_HOST ?? '127.0.0.1').trim()
  const portText = env.API_PORT ?? '3001'
  const port = Number(portText)

  if (host.length === 0) {
    throw new Error('API_HOST must not be empty')
  }

  if (!/^\d+$/.test(portText) || port < 1 || port > 65535) {
    throw new Error('API_PORT must be an integer between 1 and 65535')
  }

  return { host, port }
}

export function loadAuthConfig(env: NodeJS.ProcessEnv) {
  const databaseUrl = env.DATABASE_URL?.trim()
  if (!databaseUrl) return undefined

  const isProduction = env.NODE_ENV === 'production'
  const origin = URL.parse(env.AUTH_WEB_ORIGIN ?? (isProduction ? '' : 'http://localhost:5173'))
  if (
    !origin || !['http:', 'https:'].includes(origin.protocol) || origin.username || origin.password ||
    origin.pathname !== '/' || origin.search || origin.hash || (isProduction && origin.protocol !== 'https:')
  ) {
    throw new Error('AUTH_WEB_ORIGIN must be a web origin and must use HTTPS in production')
  }

  return { databaseUrl, webOrigin: origin.origin, secureCookie: origin.protocol === 'https:' }
}
