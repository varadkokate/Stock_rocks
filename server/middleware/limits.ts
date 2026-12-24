import { ipKeyGenerator, rateLimit } from 'express-rate-limit'
import type { Request } from 'express'
import { HttpError } from '../lib/errors'

const minutes = (n: number) => n * 60_000
const make = (windowMs: number, limit: number, code: string, message: string, byUser = true) => rateLimit({
  windowMs, limit, standardHeaders: 'draft-7', legacyHeaders: false,
  keyGenerator: (req: Request) => (byUser && req.user ? `u:${req.user.id}` : `ip:${ipKeyGenerator(req.ip ?? 'unknown')}`),
  handler: (_req, _res, next) => next(new HttpError(429, code, message)),
})

/** Counters live in memory, so each running copy of the API counts separately. */
export const limits = () => ({
  /** Before sign-in is checked: protects the login check itself. */
  address: make(minutes(1), 300, 'TOO_MANY_REQUESTS', 'Too many requests. Wait a minute and try again.', false),
  user: make(minutes(1), 120, 'TOO_MANY_REQUESTS', 'You are sending requests too quickly. Wait a minute and try again.'),
  upload: make(minutes(60), 20, 'UPLOAD_LIMIT', 'You have uploaded many documents in the last hour. Try again later.'),
  extract: make(minutes(10), 10, 'EXTRACTION_LIMIT', 'You have read many documents in the last few minutes. Try again in 10 minutes.'),
  search: make(minutes(1), 30, 'SEARCH_LIMIT', 'You are searching too quickly. Wait a moment and try again.'),
  /** Anything that may spend market-data credits shared by all customers. */
  market: make(minutes(1), 12, 'MARKET_LIMIT', 'You are requesting market data too quickly. Wait a minute and try again.'),
})
export type Limits = ReturnType<typeof limits>
