import { randomUUID } from 'node:crypto'
import express, { type NextFunction, type Request, type Response } from 'express'
import cors from 'cors'
import helmet from 'helmet'
import multer from 'multer'
import { ZodError } from 'zod'
import { env } from './env'
import { HttpError } from './lib/errors'
import { log } from './lib/log'
import { limits } from './middleware/limits'
import { health } from './routes/health'
import { stocks } from './routes/stocks'
import { strategies } from './routes/strategies'
import { analysis } from './routes/analysis'
import { backtests } from './routes/backtests'
import { paperTrading } from './routes/paperTrading'

/** Turns any thrown value into a status, a stable code and a message that is safe to show. */
export function describeError(err: unknown): { status: number; code: string; message: string; details?: unknown } {
  if (err instanceof HttpError) return { status: err.status, code: err.code, message: err.message, details: err.details }
  if (err instanceof ZodError) return { status: 400, code: 'VALIDATION', message: err.issues[0]?.message ?? 'Invalid input' }
  if (err instanceof multer.MulterError) return err.code === 'LIMIT_FILE_SIZE' ? { status: 413, code: 'FILE_TOO_LARGE', message: 'PDF exceeds the 10 MB limit.' } : { status: 400, code: 'UPLOAD_ERROR', message: 'The upload was not in the expected form.' }
  const type = (err as { type?: string })?.type
  if (type === 'entity.parse.failed') return { status: 400, code: 'MALFORMED_JSON', message: 'The request body is not valid JSON.' }
  if (type === 'entity.too.large') return { status: 413, code: 'BODY_TOO_LARGE', message: 'The request is too large.' }
  const status = (err as { status?: number })?.status
  if (status && status >= 400 && status < 500) return { status, code: 'BAD_REQUEST', message: 'The request could not be understood.' }
  return { status: 500, code: 'INTERNAL', message: 'Something went wrong on our side. Try again.' }
}

export function createApp() {
  const app = express()
  const l = app.locals.limits = limits()
  app.disable('x-powered-by')
  app.set('trust proxy', env().trustProxy)
  app.use((req, res, next) => {
    req.requestId = randomUUID()
    res.setHeader('X-Request-Id', req.requestId)
    res.setHeader('Cache-Control', 'no-store')
    const started = Date.now()
    res.on('finish', () => { if (req.path !== '/api/health') log('info', 'request', { requestId: req.requestId, method: req.method, path: req.path.replace(/[0-9a-f-]{36}/gi, ':id'), status: res.statusCode, ms: Date.now() - started, user: req.user?.id }) })
    next()
  })
  app.use(helmet({ contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] }, useDefaults: false }, frameguard: { action: 'deny' } }))
  const origins = env().production ? [env().appUrl] : [env().appUrl, 'http://localhost:3000', 'http://localhost:5173']
  app.use(cors({ origin: origins, credentials: false, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], allowedHeaders: ['Authorization', 'Content-Type'], exposedHeaders: ['X-Request-Id', 'Retry-After'], maxAge: 600 }))
  app.use('/api', l.address)
  app.use(express.json({ limit: '256kb' }))
  app.use('/api/health', health)
  app.use('/api/stocks', stocks)
  app.use('/api/strategies', strategies)
  app.use('/api/analysis', analysis)
  app.use('/api/backtests', backtests)
  app.use('/api/paper-trading', paperTrading)
  app.use((_req, _res, next) => next(new HttpError(404, 'NOT_FOUND', 'Unknown API route.')))
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(err)
    const { status, code, message, details } = describeError(err)
    if (status >= 500) log('error', 'request_failed', { requestId: req.requestId, code, error: (err as Error)?.name, message: (err as Error)?.message, stack: err instanceof HttpError ? undefined : (err as Error)?.stack })
    const retry = (details as { retryAfterSec?: number })?.retryAfterSec
    if (retry) res.setHeader('Retry-After', String(retry))
    res.status(status).json({ error: { code, message, details, requestId: req.requestId } })
  })
  return app
}
