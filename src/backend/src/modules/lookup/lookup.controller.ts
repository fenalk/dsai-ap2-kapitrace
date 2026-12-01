import { Request, Response } from 'express';
import { normalizeIndicator } from '../threat-analyzer/validators';
import { IndicatorType, SourceResult } from '../intelligence/intelligence.service';
import { logEvent, providerLabel } from '../../shared/event-log';
import { lookup, LookupCapacityExceeded, LookupUnavailable } from './lookup.service';
import { AuthRequest } from '../../middleware/auth';
import { build_history_details, type HistoryResult } from '../history/history';
import { recordLookupHistory } from '../history/history.service';

export const lookupIndicator = async (req: Request, res: Response): Promise<void> => {
  const type = String(req.params.type || 'ip').toLowerCase();
  let indicator: string;
  try { indicator = normalizeIndicator(type, req.params.indicator ?? req.params.ip); }
  catch (error) {
    res.status(400).json({ error: 'Validation Error', message: error instanceof Error ? error.message : 'Invalid indicator' });
    return;
  }
  const started = Date.now();
  try {
    const result = await lookup(type as IndicatorType, indicator);
    logLookup(type, result.source === 'cache' ? result.stale ? 'stale' : 'cache' : result.assessmentStatus === 'insufficient_data' ? 'insufficient_data' : 'api', started, result.source === 'cache' && !result.stale ? undefined : result.sources);
    // SPEC-FDE 014: awaited (Vercel may stop work after the response), but a failed write never changes the answer.
    await recordLookupHistory((req as AuthRequest).user?.id, build_history_details({ type: type as IndicatorType, indicator, result: result.assessmentStatus as HistoryResult, source: result.source, threatScore: result.threatScore, riskLevel: result.riskLevel }));
    res.json(result);
  } catch (error) {
    if (!(error instanceof LookupCapacityExceeded)) logLookup(type, error instanceof LookupUnavailable ? 'unavailable' : 'error', started, error instanceof LookupUnavailable ? error.sources : undefined);
    if (error instanceof LookupCapacityExceeded) {
      res.status(503).json({ error: error.message });
    } else if (error instanceof LookupUnavailable) {
      await recordLookupHistory((req as AuthRequest).user?.id, build_history_details({ type: type as IndicatorType, indicator, result: 'unavailable' }));
      const retry = Math.min(...error.sources.filter(source => source.retryAfter).map(source => source.retryAfter!));
      if (Number.isFinite(retry)) res.setHeader('Retry-After', retry);
      res.status(503).json({ error: error.message, sources: error.sources, threatScore: null, riskLevel: null, assessmentStatus: 'unavailable' });
    } else {
      console.error('Lookup storage or configuration failure');
      res.status(500).json({ error: 'Failed to process lookup' });
    }
  }
};
/** SPEC-FDE 011, E3: outcome and provider statuses only; the indicator is never logged. Cache hits carry no fresh statuses. */
function logLookup(type: string, result: string, started: number, sources?: SourceResult[]): void {
  const providers = sources && Object.fromEntries(sources.filter(source => source.status !== 'not_applicable').map(source => [providerLabel(source.name), source.status]));
  logEvent('lookup', { type, result, providers, durationMs: Date.now() - started }, result === 'error' ? 'error' : 'info');
}
export const lookupIp = lookupIndicator;
