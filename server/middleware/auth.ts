import type { NextFunction, Request, Response } from 'express'
import type { SupabaseClient } from '@supabase/supabase-js'
import { anonClient, userClient } from '../lib/supabase'
import { HttpError } from '../lib/errors'
import { log } from '../lib/log'

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express { interface Request { user?: { id: string; email?: string }; db?: SupabaseClient; requestId?: string } }
}

/** Verifies the Supabase access token with Supabase Auth and attaches an RLS-scoped DB client. */
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const h = req.headers.authorization
    const token = h?.startsWith('Bearer ') ? h.slice(7).trim() : ''
    if (!token || token.length > 8192) throw new HttpError(401, 'UNAUTHENTICATED', 'Sign in to continue.')
    const { data, error } = await anonClient().auth.getUser(token)
    if (error) {
      const status = (error as { status?: number }).status ?? 0
      // Only a definite "no" from the auth service means the session is bad. Anything else is an outage, and must not sign people out.
      if (status >= 400 && status < 500 && status !== 429) throw new HttpError(401, 'SESSION_EXPIRED', 'Your session has expired. Please sign in again.')
      log('error', 'auth_unavailable', { requestId: req.requestId, status, name: error.name })
      throw new HttpError(503, 'AUTH_UNAVAILABLE', 'We could not check your sign-in right now. Try again in a minute.')
    }
    if (!data.user) throw new HttpError(401, 'SESSION_EXPIRED', 'Your session has expired. Please sign in again.')
    req.user = { id: data.user.id, email: data.user.email ?? undefined }
    req.db = userClient(token)
    req.app.locals.limits.user(req, res, next)
  } catch (e) { next(e) }
}
