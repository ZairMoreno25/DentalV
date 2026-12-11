import cookie from '@fastify/cookie'
import Fastify, { type FastifyServerOptions } from 'fastify'
import type { loadAuthConfig } from './config.ts'
import { createDatabasePool } from './db/pool.ts'
import { authRoutes } from './modules/auth/routes.ts'
import { dentistRoutes } from './modules/dentists/routes.ts'
import { healthRoutes } from './modules/health/routes.ts'
import { patientRoutes } from './modules/patients/routes.ts'
import { userRoutes } from './modules/users/routes.ts'

export function buildApp(options: FastifyServerOptions = {}, auth?: ReturnType<typeof loadAuthConfig>) {
  const app = Fastify(options)

  app.register(healthRoutes, { prefix: '/api' })
  if (auth) {
    const pool = createDatabasePool(auth.databaseUrl)
    app.addHook('onClose', () => pool.end())
    app.register(cookie)
    app.register(authRoutes, { pool, webOrigin: auth.webOrigin, secureCookie: auth.secureCookie, prefix: '/api/auth' })
    app.register(userRoutes, { pool, webOrigin: auth.webOrigin, prefix: '/api/users' })
    app.register(patientRoutes, { pool, webOrigin: auth.webOrigin, prefix: '/api/patients' })
    app.register(dentistRoutes, { pool, webOrigin: auth.webOrigin, prefix: '/api/dentists' })
  }

  return app
}
