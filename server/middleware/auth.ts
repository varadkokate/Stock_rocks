import type { NextFunction, Request, Response } from 'express'
import type { SupabaseClient } from '@supabase/supabase-js'
import { anonClient, userClient } from '../lib/supabase'
import { HttpError } from '../lib/errors'

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express { interface Request { user?: { id: string; email?: string }; db?: SupabaseClient; token?: string } }
}

/** Verifies the Supabase access token with Supabase Auth and attaches an RLS-scoped DB client. */
export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const h = req.headers.authorization
    const token = h?.startsWith('Bearer ') ? h.slice(7).trim() : ''
    if (!token) throw new HttpError(401, 'UNAUTHENTICATED', 'Sign in to continue.')
    const { data, error } = await anonClient().auth.getUser(token)
    if (error || !data.user) throw new HttpError(401, 'UNAUTHENTICATED', 'Your session is invalid or expired. Please sign in again.')
    req.user = { id: data.user.id, email: data.user.email ?? undefined }
    req.token = token
    req.db = userClient(token)
    next()
  } catch (e) { next(e) }
}