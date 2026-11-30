import express, { type Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';

import authRoutes from './modules/auth/auth.route';
import lookupRoutes from './modules/lookup/lookup.route';
import watchlistRoutes from './modules/watchlist/watchlist.route';
import watchlistRefreshRoutes from './modules/watchlist/watchlist-refresh.route';
import { corsOrigins, trustProxy } from './shared/config';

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
    app.use(morgan('dev'));
  }

  app.use('/api/auth', authRoutes);
  app.use('/api/lookup', lookupRoutes);
  app.use('/api/watchlist', watchlistRoutes);
  app.use('/api/internal/watchlist', watchlistRefreshRoutes);

  app.get('/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date() });
  });
  return app;
}

const app = createApp();

export { app };
export default app;
