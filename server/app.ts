import express, { type NextFunction, type Request, type Response } from 'express'
import cors from 'cors'
import helmet from 'helmet'
import rateLimit from 'express-rate-limit'
import multer from 'multer'
import { ZodError } from 'zod'
import { env } from './env'
import { HttpError } from './lib/errors'
import { health } from './routes/health'
import { stocks } from './routes/stocks'
import { strategies } from './routes/strategies'
import { analysis } from './routes/analysis'
import { backtests } from './routes/backtests'
import { paperTrading } from './routes/paperTrading'

export function createApp() {
  const app = express()
  app.disable('x-powered-by')
  app.use(helmet())
  app.use(cors({ origin: [env().appUrl, 'http://localhost:3000', 'http://localhost:5173'], credentials: false }))
  app.use(express.json({ limit: '1mb' }))
  app.use('/api', rateLimit({ windowMs: 60_000, limit: 240, standardHeaders: true, legacyHeaders: false }))
  app.use('/api/health', health)
  app.use('/api/stocks', stocks)
  app.use('/api/strategies', strategies)
  app.use('/api/analysis', analysis)
  app.use('/api/backtests', backtests)
  app.use('/api/paper-trading', paperTrading)
  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'NOT_FOUND', 'Unknown API route.')))
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } })
    if (err instanceof ZodError) return res.status(400).json({ error: { code: 'VALIDATION', message: err.issues[0]?.message ?? 'Invalid input' } })
    if (err instanceof multer.MulterError) return res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ error: { code: 'UPLOAD_ERROR', message: err.code === 'LIMIT_FILE_SIZE' ? 'PDF exceeds the 10 MB limit.' : err.message } })
    console.error('[api] unhandled', err)
    res.status(500).json({ error: { code: 'INTERNAL', message: 'Unexpected server error.' } })
  })
  return app
}
