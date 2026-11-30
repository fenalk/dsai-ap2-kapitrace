import { Request, Response } from 'express';
import { normalizeIndicator } from '../threat-analyzer/validators';
import { IndicatorType } from '../intelligence/intelligence.service';
import { lookup, LookupCapacityExceeded, LookupUnavailable } from './lookup.service';

export const lookupIndicator = async (req: Request, res: Response): Promise<void> => {
  const type = String(req.params.type || 'ip').toLowerCase();
  let indicator: string;
  try { indicator = normalizeIndicator(type, req.params.indicator ?? req.params.ip); }
  catch (error) {
    res.status(400).json({ error: 'Validation Error', message: error instanceof Error ? error.message : 'Invalid indicator' });
    return;
  }
  try {
    res.json(await lookup(type as IndicatorType, indicator));
  } catch (error) {
    if (error instanceof LookupCapacityExceeded) {
      res.status(503).json({ error: error.message });
    } else if (error instanceof LookupUnavailable) {
      const retry = Math.min(...error.sources.filter(source => source.retryAfter).map(source => source.retryAfter!));
      if (Number.isFinite(retry)) res.setHeader('Retry-After', retry);
      res.status(503).json({ error: error.message, sources: error.sources, threatScore: null, riskLevel: null, assessmentStatus: 'unavailable' });
    } else {
      console.error('Lookup storage or configuration failure');
      res.status(500).json({ error: 'Failed to process lookup' });
    }
  }
};
export const lookupIp = lookupIndicator;
