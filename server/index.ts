import { createApp } from './app'
import { env, missingEnv, productionProblems } from './env'
import { log } from './lib/log'

let e: ReturnType<typeof env>
try { e = env() } catch (err) { console.error((err as Error).message); process.exit(1) }

if (e.production) {
  const problems = productionProblems(e)
  if (problems.length) { console.error('Refusing to start in production:\n' + problems.map(p => ` - ${p}`).join('\n')); process.exit(1) }
} else for (const [service, vars] of Object.entries(missingEnv(e))) if (vars.length) log('warn', 'not_configured', { service, missing: vars })

const server = createApp().listen(e.port, () => log('info', 'listening', { port: e.port }))
server.headersTimeout = 20_000
server.requestTimeout = 60_000   // time to receive a request, not to answer it
server.keepAliveTimeout = 65_000

const stop = (signal: string) => { log('info', 'stopping', { signal }); server.close(() => process.exit(0)); setTimeout(() => process.exit(1), 15_000).unref() }
process.on('SIGTERM', () => stop('SIGTERM')); process.on('SIGINT', () => stop('SIGINT'))
process.on('unhandledRejection', err => log('error', 'unhandled_rejection', { message: (err as Error)?.message }))
