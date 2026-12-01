import express, { type Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';

import authRoutes from './modules/auth/auth.route';
import lookupRoutes from './modules/lookup/lookup.route';
import watchlistRoutes from './modules/watchlist/watchlist.route';
import historyRoutes from './modules/history/history.route';
import watchlistRefreshRoutes from './modules/watchlist/watchlist-refresh.route';
import { corsOrigins, trustProxy } from './shared/config';
import { health } from './modules/monitoring/health';
import { requireCronSecret, runCacheCleanup } from './modules/monitoring/cache-cleanup';
import { mask_request_path, REQUEST_LOG_FORMAT } from './modules/monitoring/request-log';

// D4 of SPEC-FDE 011: the request log shows the route without the queried indicator.
morgan.token('masked-path', req => mask_request_path((req as express.Request).originalUrl ?? req.url ?? '/'));

// /health is public; each API module applies its own authentication in its router.
// Proxy and CORS settings are read when the app is created (SPEC-FDE 009, E3/E4).
export function createApp(): Express {
  const app = express();
  const hops = trustProxy();
  if (hops) app.set('trust proxy', hops);

  app.use(helmet());
  // Retry-After is not CORS-safelisted; the lookup page needs it for 429/503 messages.
  // With CORS_ORIGINS, a function that rejects unlisted origins makes cors() skip every CORS header.
  // No credentials: the token travels in Authorization. Enabling credentials needs its own SPEC and must forbid '*'.
  const origins = corsOrigins();
  const origin: cors.CorsOptions['origin'] = origins
    ? (requestOrigin, done) => done(null, requestOrigin !== undefined && origins.includes(requestOrigin) ? requestOrigin : false)
    : '*';
  app.use(cors({ origin, exposedHeaders: ['Retry-After'] }));
  app.use(express.json());

  // Only log HTTP requests outside test environment
  if (process.env.NODE_ENV !== 'test') {
    app.use(morgan(REQUEST_LOG_FORMAT));
  }

  app.use('/api/auth', authRoutes);
  app.use('/api/lookup', lookupRoutes);
  app.use('/api/watchlist', watchlistRoutes);
  app.use('/api/history', historyRoutes);
  // Vercel Cron (SPEC-FDE 011, D2): GET with Authorization: Bearer <CRON_SECRET>; 404 when the secret is not set.
  app.get('/api/internal/cache-cleanup', requireCronSecret, runCacheCleanup);
  app.use('/api/internal/watchlist', watchlistRefreshRoutes);

  // Public: database and provider state only, never error details (SPEC-FDE 011, E2).
  app.get('/health', health);
  return app;
}

const app = createApp();

export { app };
export default app;
