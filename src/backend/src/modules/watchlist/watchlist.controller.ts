import { Response } from 'express';
import { AuthRequest } from '../../middleware/auth';
import prisma from '../../shared/prisma';
import {
  isValidIPv4,
  isValidIPv6,
  isValidDomain,
  isValidHash
} from '../threat-analyzer/validators';
import { readCachedAssessments } from '../lookup/lookup.service';
import { staleMaxAgeSeconds } from '../../shared/config';
import { errorLabel, logEvent } from '../../shared/event-log';
import { build_watchlist_report, parse_report_types, report_cache_requests } from './watchlist-report';

export const getWatchlist = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    if (!req.user || !req.user.id) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const items = await prisma.watchlist.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: 'desc' }
    });
    res.json(items);
  } catch (error) {
    console.error('Error fetching watchlist:', error);
    res.status(500).json({ error: 'Failed to fetch watchlist' });
  }
};

export const addToWatchlist = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    if (!req.user || !req.user.id) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const { itemValue, itemType } = req.body;

    if (!itemValue || !itemType) {
      res.status(400).json({ error: 'itemValue and itemType are required' });
      return;
    }

    const cleanValue = String(itemValue).trim();
    const cleanType = String(itemType).trim().toLowerCase();

    // Validate type and value conformity
    if (cleanType === 'ip') {
      if (!isValidIPv4(cleanValue) && !isValidIPv6(cleanValue)) {
        res.status(400).json({ error: 'Invalid IP address format' });
        return;
      }
    } else if (cleanType === 'domain') {
      if (!isValidDomain(cleanValue)) {
        res.status(400).json({ error: 'Invalid domain format conforming to RFC 1035' });
        return;
      }
    } else if (cleanType === 'hash') {
      if (!isValidHash(cleanValue)) {
        res.status(400).json({ error: 'Invalid cryptographic hash format (MD5, SHA-1, SHA-256)' });
        return;
      }
    } else if (cleanType === 'email') {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanValue)) {
        res.status(400).json({ error: 'Invalid email address format' });
        return;
      }
    } else {
      res.status(400).json({ error: `Unsupported itemType "${itemType}"` });
      return;
    }

    const item = await prisma.watchlist.create({
      data: {
        userId: req.user.id,
        itemValue: cleanValue,
        itemType: cleanType
      }
    });

    res.status(201).json(item);
  } catch (error) {
    console.error('Error adding to watchlist:', error);
    res.status(500).json({ error: 'Failed to add to watchlist' });
  }
};

export const removeFromWatchlist = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    if (!req.user || !req.user.id) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const id = req.params.id;
    if (typeof id !== 'string') { res.status(400).json({ error: 'Invalid watchlist ID' }); return; }

    // Verify ownership before deleting
    const item = await prisma.watchlist.findFirst({
      where: { id, userId: req.user.id }
    });

    if (!item) {
      res.status(404).json({ error: 'Watchlist item not found or unauthorized' });
      return;
    }

    await prisma.watchlist.delete({
      where: { id }
    });

    res.json({ message: 'Removed successfully', id });
  } catch (error) {
    console.error('Error removing from watchlist:', error);
    res.status(500).json({ error: 'Failed to remove from watchlist' });
  }
};

/**
 * Report of the user's own items (SPEC-FDE 012, E3): reads only the lookup cache and the scheduled refresh result,
 * never a provider. Nothing is stored and no indicator is logged.
 */
export const getWatchlistReport = async (req: AuthRequest, res: Response): Promise<void> => {
  res.set('Cache-Control', 'no-store');
  if (!req.user || !req.user.id) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  const types = parse_report_types(req.query.types);
  if (!types) {
    res.status(400).json({ error: 'Validation Error', message: 'types must be "all" or a comma-separated list of ip, domain, hash' });
    return;
  }
  // Failing step, logged as a fixed category: never the user, the filters or an indicator.
  let stage: 'user' | 'watchlist' | 'cache' = 'user';
  try {
    const user = await prisma.user.findUnique({ where: { id: req.user.id }, select: { email: true } });
    if (!user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    stage = 'watchlist';
    const items = await prisma.watchlist.findMany({ where: { userId: req.user.id }, orderBy: { createdAt: 'desc' } });
    stage = 'cache';
    const cache = await readCachedAssessments(report_cache_requests(items, types));
    const now = Date.now();
    const report = build_watchlist_report(items, cache, types, now, staleMaxAgeSeconds() * 1000);
    res.json({ generatedAt: new Date(now).toISOString(), user: { email: user.email }, filters: { types }, ...report });
  } catch (error) {
    logEvent('watchlist_report', { result: 'error', stage, error: errorLabel(error) }, 'error');
    res.status(500).json({ error: 'Failed to build watchlist report' });
  }
};
