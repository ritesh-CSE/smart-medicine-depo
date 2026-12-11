import type { ErrorRequestHandler, RequestHandler } from 'express';
import { Prisma } from '@prisma/client';
import { ZodError } from 'zod';
import { AppError } from '../lib/errors';
import { sendError } from '../lib/http';
import { env } from '../config/env';

export const notFoundHandler: RequestHandler = (req, res) => {
  sendError(res, 404, 'NOT_FOUND', `Route ${req.method} ${req.originalUrl} not found`);
};

// Express 5 forwards rejected promises from async handlers here automatically.
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof AppError) {
    sendError(res, err.statusCode, err.code, err.message, err.details);
    return;
  }

  if (err instanceof ZodError) {
    sendError(
      res,
      400,
      'VALIDATION_ERROR',
      'Request validation failed',
      err.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    );
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      sendError(res, 409, 'CONFLICT', 'A record with these unique values already exists', {
        fields: err.meta?.target,
      });
      return;
    }
    if (err.code === 'P2025') {
      sendError(res, 404, 'NOT_FOUND', 'Requested record was not found');
      return;
    }
    if (err.code === 'P2003') {
      sendError(res, 400, 'INVALID_REFERENCE', 'A referenced record does not exist');
      return;
    }
  }

  // MySQL CHECK constraint violations (e.g. negative stock) surface as unknown request errors.
  if (err instanceof Prisma.PrismaClientUnknownRequestError && /Check constraint '([^']+)'/.test(err.message)) {
    const constraint = err.message.match(/Check constraint '([^']+)'/)?.[1];
    sendError(res, 400, 'INTEGRITY_VIOLATION', 'The change would violate a data integrity rule', { constraint });
    return;
  }

  // Malformed JSON body
  if (err?.type === 'entity.parse.failed') {
    sendError(res, 400, 'INVALID_JSON', 'Request body is not valid JSON');
    return;
  }
  if (err?.type === 'entity.too.large') {
    sendError(res, 413, 'PAYLOAD_TOO_LARGE', 'Request body is too large');
    return;
  }

  if (env.NODE_ENV !== 'test') {
    console.error('[unhandled-error]', err);
  }
  // Never leak internal error details to clients.
  sendError(res, 500, 'INTERNAL_ERROR', 'An unexpected error occurred');
};
