export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) { super(message) }
}
export const notConfigured = (what: string, vars: string[]) =>
  new HttpError(503, 'NOT_CONFIGURED', `${what} is not configured. Set ${vars.join(', ')} in .env.local and restart the API server.`)