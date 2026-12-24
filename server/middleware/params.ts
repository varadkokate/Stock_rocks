import type { RequestParamHandler } from 'express'
import { HttpError } from '../lib/errors'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const validId: RequestParamHandler = (_req, _res, next, id) => next(UUID.test(id) ? undefined : new HttpError(400, 'BAD_ID', 'Invalid id.'))
