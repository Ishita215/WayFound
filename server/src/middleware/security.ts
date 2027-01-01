import type { NextFunction, Request, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { MulterError } from 'multer';
import mongoose from 'mongoose';
import { allowedOrigins, isTest } from '../config.ts';
import { HttpError } from '../lib/http.ts';
import { logger } from '../lib/logger.ts';

/**
 * Cross-site request protection. Session cookies are SameSite=Lax, and any state-changing
 * request that carries an Origin must come from a site we know.
 */
export function checkOrigin(req: Request, _res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.headers.origin;
  if (origin && !allowedOrigins.includes(origin)) throw new HttpError(403, 'This request came from an unknown website.');
  if (!origin && req.headers['sec-fetch-site'] === 'cross-site') throw new HttpError(403, 'This request came from an unknown website.');
  next();
}

const limiter = (minutes: number, limit: number, message: string) =>
  rateLimit({
    windowMs: minutes * 60_000, limit, standardHeaders: 'draft-8', legacyHeaders: false,
    skip: () => isTest && !process.env.TEST_RATE_LIMITS,
    handler: () => { throw new HttpError(429, message); },
  });
export const apiLimiter = limiter(1, 300, 'Too many requests. Please wait a minute.');
export const authLimiter = limiter(15, 20, 'Too many attempts. Please wait 15 minutes and try again.');
export const mailLimiter = limiter(60, 6, 'Too many emails requested. Please try again in an hour.');
export const writeLimiter = limiter(10, 40, 'You are posting very quickly. Please wait a few minutes.');
export const aiLimiter = limiter(10, 40, 'The assistant is getting a lot of requests from you. Please wait a few minutes.');
export const areaLimiter = limiter(10, 300, 'You have loaded a lot of areas. Please wait a few minutes.');
export const osmLimiter = limiter(10, 30, 'Too many map lookups. Please wait a few minutes.');

export function errorHandler(err: any, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) {
    return void res.status(err.status).json({ error: err.message, fields: err.fields, code: err.code });
  }
  if (err instanceof MulterError) {
    const message = err.code === 'LIMIT_FILE_SIZE' ? 'Each photo must be smaller than 8 MB.'
      : err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE' ? 'You can add up to 5 photos.' : 'The upload could not be read.';
    return void res.status(422).json({ error: message, fields: { images: message } });
  }
  if (err instanceof mongoose.Error.ValidationError) return void res.status(422).json({ error: 'Some details are not valid.' });
  if (err instanceof mongoose.Error.CastError) return void res.status(404).json({ error: 'That item could not be found.' });
  if (err?.code === 11000) return void res.status(409).json({ error: 'That already exists.' });
  if (err?.type === 'entity.parse.failed') return void res.status(400).json({ error: 'The request could not be read.' });
  if (err?.type === 'entity.too.large') return void res.status(413).json({ error: 'The request is too large.' });
  (req.log ?? logger).error({ err }, 'Unhandled error');
  res.status(500).json({ error: 'Something went wrong on our side. Please try again.' });
}
