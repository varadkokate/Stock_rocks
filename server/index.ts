import { createApp } from './app'
import { env, missingEnv } from './env'

const e = env()
const m = missingEnv(e)
for (const [svc, vars] of Object.entries(m)) if (vars.length) console.warn(`[config] ${svc === 'openai' ? e.aiProvider : svc} not configured - missing: ${vars.join(', ')}`)
createApp().listen(e.port, () => console.log(`[api] listening on http://localhost:${e.port}`))
