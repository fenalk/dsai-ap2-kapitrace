import { Router } from 'express';
import { getWatchlist, getWatchlistReport, addToWatchlist, removeFromWatchlist } from './watchlist.controller';
import { authenticate } from '../../middleware/auth';

const router = Router();

router.use(authenticate);

router.get('/', getWatchlist);
router.get('/report', getWatchlistReport);
router.post('/', addToWatchlist);
router.delete('/:id', removeFromWatchlist);

export default router;
