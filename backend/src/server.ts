import { buildApp } from './app.ts'
import { loadAuthConfig, loadConfig } from './config.ts'

const config = loadConfig(process.env)
const app = buildApp({ logger: true }, loadAuthConfig(process.env))

await app.listen(config)
