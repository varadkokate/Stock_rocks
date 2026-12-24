import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'

try {
  for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
    const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/)
    if (match && ['PYTHON_EXECUTABLE', 'CATALYST_MODEL', 'CATALYST_CORE_URL', 'CATALYST_CORE_TOKEN'].includes(match[1]) && process.env[match[1]] === undefined) {
      process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, '')
    }
  }
} catch {}

const python = process.env.PYTHON_EXECUTABLE || 'python'
const port = new URL(process.env.CATALYST_CORE_URL || 'http://127.0.0.1:8789').port || '8789'
const child = spawn(python, ['-m', 'uvicorn', 'catalyst_core.api:app', '--host', '127.0.0.1', '--port', port], { stdio: 'inherit', windowsHide: true })
child.on('error', error => { console.error(`[python-model] unable to start: ${error.message}`); process.exitCode = 1 })
child.on('exit', (code, signal) => { if (signal) process.kill(process.pid, signal); else process.exitCode = code ?? 1 })
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal))
