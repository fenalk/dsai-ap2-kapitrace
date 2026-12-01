import { Response } from 'express';
import { AuthRequest } from '../../middleware/auth';
import prisma from '../../shared/prisma';
import { errorLabel, logEvent } from '../../shared/event-log';
import { HISTORY_ACTION, parse_history_details, parse_history_limit } from './history';

/** GET /api/history (SPEC-FDE 014, E2): the user's own lookups, newest first. */
export const getHistory = async (req: AuthRequest, res: Response): Promise<void> => {
  res.set('Cache-Control', 'no-store');
  if (!req.user || !req.user.id) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  const limit = parse_history_limit(req.query.limit);
  if (limit === null) {
    res.status(400).json({ error: 'Validation Error', message: 'limit must be an integer from 1 to 100' });
    return;
  }
  try {
    const rows = await prisma.auditLog.findMany({
      where: { userId: req.user.id, action: HISTORY_ACTION },
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: { id: true, createdAt: true, details: true }
    });
    const items = rows.flatMap(row => {
      const details = parse_history_details(row.details);
      return details ? [{ id: row.id, createdAt: row.createdAt.toISOString(), ...details }] : [];
    });
    res.json({ items });
  } catch (error) {
    logEvent('history', { result: 'error', error: errorLabel(error) }, 'error');
    res.status(500).json({ error: 'Failed to fetch history' });
  }
};
