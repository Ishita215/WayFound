import { existsSync } from 'node:fs';
import path from 'node:path';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import mongoose from 'mongoose';
import { pinoHttp } from 'pino-http';
import { allowedOrigins, config, secureCookies, serverRoot, uploadDir } from './config.ts';
import { HttpError } from './lib/http.ts';
import { logger } from './lib/logger.ts';
import { loadUser } from './middleware/auth.ts';
import { apiLimiter, checkOrigin, errorHandler } from './middleware/security.ts';
import { adminRouter } from './routes/admin.ts';
import { aiRouter } from './routes/ai.ts';
import { authRouter } from './routes/auth.ts';
import { businessPortal, businessesRouter } from './routes/business.ts';
import { communityRouter, flagsRouter } from './routes/community.ts';
import { locationsRouter } from './routes/locations.ts';
import { meRouter } from './routes/me.ts';
import { platformRouter } from './routes/platform.ts';
import { reportsRouter } from './routes/reports.ts';

export function createApp() {
  const app = express();
  app.set('trust proxy', config.TRUST_PROXY);
  app.set('query parser', 'simple');
  app.use(helmet({
    contentSecurityPolicy: { directives: {
      defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"], fontSrc: ["'self'"], connectSrc: ["'self'"], objectSrc: ["'none'"], frameAncestors: ["'none'"], baseUri: ["'self'"],
      imgSrc: ["'self'", 'data:', 'blob:', 'https://tile.openstreetmap.org', 'https://res.cloudinary.com'], upgradeInsecureRequests: secureCookies ? [] : null,
    } },
    strictTransportSecurity: secureCookies ? undefined : false, crossOriginEmbedderPolicy: false,
    // OpenStreetMap tiles require a referrer.
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  }));
  app.use((_req, res, next) => { res.setHeader('Permissions-Policy', 'geolocation=(self), microphone=(self), camera=(self)'); next(); });
  app.use(compression());
  app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url === '/api/health' }, serializers: { req: (r) => ({ id: r.id, method: r.method, url: r.url.split('?')[0] }), res: (r) => ({ statusCode: r.statusCode }) } }));
  app.use('/uploads', express.static(uploadDir, { immutable: true, maxAge: '365d', index: false, dotfiles: 'deny', setHeaders: (res) => res.setHeader('Content-Security-Policy', "default-src 'none'") }));

  app.get('/api/health', (_req, res) => {
    const db = mongoose.connection.readyState === 1;
    res.status(db ? 200 : 503).json({ ok: db, database: db ? 'connected' : 'disconnected' });
  });

  const api = express.Router();
  api.use(cors({ origin: allowedOrigins, credentials: true }), apiLimiter, checkOrigin, express.json({ limit: '200kb' }), cookieParser(), loadUser);
  api.use((_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  api.use('/auth', authRouter);
  api.use('/me', meRouter);
  api.use('/locations', locationsRouter);
  api.use('/reports', reportsRouter);
  api.use('/community', communityRouter);
  api.use('/flags', flagsRouter);
  api.use('/businesses', businessesRouter);
  api.use('/business', businessPortal);
  api.use('/admin', adminRouter);
  api.use('/ai', aiRouter);
  api.use('/', platformRouter);
  api.use(() => { throw new HttpError(404, 'This address does not exist.'); });
  app.use('/api', api);

  if (config.SERVE_CLIENT) {
    const dist = path.resolve(serverRoot, '../client/dist');
    if (!existsSync(dist)) logger.warn('SERVE_CLIENT is on, but client/dist does not exist. Run the build first.');
    app.use('/assets', express.static(path.join(dist, 'assets'), { immutable: true, maxAge: '365d' }));
    app.use(express.static(dist, { maxAge: '1h', index: false }));
    app.get('/{*path}', (_req, res) => res.sendFile(path.join(dist, 'index.html'), { headers: { 'Cache-Control': 'no-cache' } }));
  }
  app.use(errorHandler);
  return app;
}
