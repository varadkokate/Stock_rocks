import { log } from './log'

export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) { super(message) }
}

/** The user learns that a feature is unavailable; which setting is missing goes to the server log only. */
export const notConfigured = (what: string, vars: string[]) => {
  log('error', 'not_configured', { what, missing: vars })
  return new HttpError(503, 'NOT_CONFIGURED', `${what} is not available because the server is not fully set up.`)
}

/** Database and storage errors can contain table, column and constraint names, so they are logged and replaced by a generic message. */
export function dbError(where: string, error: { message?: string; code?: string } | null | undefined): HttpError {
  log('error', 'database_error', { where, code: error?.code, message: error?.message })
  if (!error?.code && /fetch failed|timeout|aborted|network/i.test(error?.message ?? '')) return new HttpError(503, 'DB_UNAVAILABLE', 'The database could not be reached. Try again in a minute.')
  return new HttpError(500, 'DB_ERROR', 'Something went wrong while saving or loading your data. Try again.')
}
