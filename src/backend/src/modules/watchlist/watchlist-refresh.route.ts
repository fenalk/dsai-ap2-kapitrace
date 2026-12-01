import { createHash, timingSafeEqual } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { watchlistRefreshSecret } from '../../shared/config';
import { refreshWatchlist } from './watchlist-refresh.service';

// Internal trigger of the scheduled refresh (SPEC-FDE 010, E5). Not behind user JWT or the lookup limit:
// it authenticates with its own secret. Without the secret configured the route does not exist.
const router = Router();
const digest = (value: string) => createHash('sha256').update(value).digest();

router.post('/refresh', async (req: Request, res: Response): Promise<void> => {
  const secret = watchlistRefreshSecret();
  if (!secret) { res.status(404).json({ error: 'Not found' }); return; }
  const header = req.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  // Equal-length digests: the comparison time does not depend on where the token differs.
  if (!timingSafeEqual(digest(token), digest(secret))) { res.status(401).json({ error: 'Unauthorized' }); return; }
  try {
    res.json(await refreshWatchlist());
  } catch (error) {
    console.error(`watchlist.refresh failed: ${error instanceof Error ? error.name : 'unknown'}`);
    res.status(500).json({ error: 'Failed to refresh watchlist' });
  }
});

export default router;
