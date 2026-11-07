import cookieParser from 'cookie-parser';
import express, { type ErrorRequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import type { AppConfig } from './config.js';
import {
  RepositoryRejectedError,
  RepositoryUnavailableError,
  type AdminRepository,
  type AuthProvider,
  type Repository,
} from './repositories/types.js';
import { adminRouter } from './routes/admin.js';
import { sameOriginJsonOnly } from './routes/agent-session.js';
import { authRouter } from './routes/auth.js';
import { eventsRouter } from './routes/events.js';
import { publicRouter } from './routes/public.js';

// The admin CSV import is the largest body (up to ~100k characters).
const ADMIN_BODY_LIMIT = '128kb';
export const TOO_MANY_REQUESTS = { error: 'Too many requests. Wait a minute and try again.' };

export interface AppDependencies {
  readonly repository: Repository;
  readonly admin: AdminRepository;
  readonly auth: AuthProvider;
  readonly config: AppConfig;
  readonly logger: Logger;
  readonly now?: () => Date;
}

function clientErrorStatus(error: unknown): number | null {
  if (typeof error !== 'object' || error === null || !('status' in error)) return null;
  const { status } = error;
  return typeof status === 'number' && status >= 400 && status < 500 ? status : null;
}

function serverErrorStatus(error: unknown): number {
  if (error instanceof RepositoryUnavailableError) return 503;
  if (error instanceof RepositoryRejectedError) return 400;
  return 500;
}

function errorHandler(logger: Logger): ErrorRequestHandler {
  return (error: unknown, request, response, next) => {
    if (response.headersSent) return next(error);

    const status = clientErrorStatus(error) ?? serverErrorStatus(error);
    if (status >= 500) logger.error({ err: error, path: request.path }, 'request failed');
    else logger.warn({ err: error, path: request.path }, 'request rejected');
    response.status(status).json({ error: status < 500 ? 'bad_request' : 'unavailable' });
  };
}

export function createApp({ repository, admin, auth, config, logger, now = () => new Date() }: AppDependencies) {
  const app = express();
  const routeDependencies = { repository, config, logger, now };
  const agentDependencies = { admin, auth, isSecure: config.isSecure, publicBaseUrl: config.publicBaseUrl };
  const agentWrites = [sameOriginJsonOnly(config.allowedOrigins), express.json({ limit: ADMIN_BODY_LIMIT })];

  app.set('trust proxy', config.trustProxy);
  app.disable('x-powered-by');

  app.use(pinoHttp({ logger, autoLogging: { ignore: (request) => request.url === '/healthz' } }));
  // JSON only: nothing here is ever rendered as a page, so the strictest CSP applies.
  app.use(helmet({ contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } } }));
  app.use(cookieParser());

  app.get('/healthz', (_request, response) => {
    response.json({ ok: true });
  });
  app.use('/api/events', eventsRouter(routeDependencies));
  app.use('/api/public', rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: 'draft-8', legacyHeaders: false, message: TOO_MANY_REQUESTS }), publicRouter(routeDependencies));
  app.use('/api/auth', ...agentWrites, authRouter({ ...agentDependencies, logger }));
  app.use('/api/admin', ...agentWrites, adminRouter({ ...agentDependencies, repository, now }));
  app.use((_request, response) => {
    response.status(404).json({ error: 'not_found' });
  });
  app.use(errorHandler(logger));

  return app;
}
