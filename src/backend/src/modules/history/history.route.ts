import { Router } from 'express';
import { authenticate } from '../../middleware/auth';
import { getHistory } from './history.controller';

const router = Router();
router.use(authenticate);
router.get('/', getHistory);

export default router;
