// Pure watchlist rules (SPEC-FDE 006, F5): no React, no I/O.
import type { WatchlistItem } from './api';
import type { BadgeTone } from '../components/ui/Badge';
import { riskBand } from './lookup-result';

export type WatchlistFilter = 'all' | 'ip' | 'domain' | 'hash';
export const watchlistFilters: { value: WatchlistFilter; label: string }[] = [
  { value: 'all', label: 'Todos' },
  { value: 'ip', label: 'IP' },
  { value: 'domain', label: 'Domínio' },
  { value: 'hash', label: 'Hash' },
];

const typeLabels: Record<string, string> = { ip: 'IP', domain: 'Domínio', hash: 'Hash', email: 'Email' };
/** Display name of an item type; unknown types stay as stored. */
export const watchlistTypeLabel = (type: string): string => typeLabels[type] ?? type;

/** Local filter by type and case-insensitive text in the value (F5.2). Keeps the original order. */
export function filterWatchlist(items: readonly WatchlistItem[], type: WatchlistFilter, text: string): WatchlistItem[] {
  const needle = text.trim().toLowerCase();
  return items.filter(item => (type === 'all' || item.itemType === type) && (!needle || item.itemValue.toLowerCase().includes(needle)));
}

/** Number of items per filter option, for the counters next to each option. */
export function countByFilter(items: readonly WatchlistItem[]): Record<WatchlistFilter, number> {
  const counts: Record<WatchlistFilter, number> = { all: items.length, ip: 0, domain: 0, hash: 0 };
  for (const item of items) if (item.itemType === 'ip' || item.itemType === 'domain' || item.itemType === 'hash') counts[item.itemType]++;
  return counts;
}

/**
 * Address that repeats the lookup of an item (F5.3); /lookup runs it on open (F2.2).
 * Null for types without a lookup (email): no button that does nothing.
 */
export function lookupHref(item: Pick<WatchlistItem, 'itemType' | 'itemValue'>): string | null {
  if (item.itemType !== 'ip' && item.itemType !== 'domain' && item.itemType !== 'hash') return null;
  return `/lookup?${new URLSearchParams({ type: item.itemType, q: item.itemValue }).toString()}`;
}

export interface RefreshSummary {
  /** Main text of the "Última reavaliação" cell. */
  label: string;
  tone: BadgeTone;
  /** Extra line (e.g. the last valid result kept after a failed refresh), or null. */
  detail: string | null;
  /** ISO date of the refresh, or null when it never ran. */
  checkedAt: string | null;
}

/** "Alto · 85": risk band and rounded score; null without a valid metric (never "0" for missing data). */
function scoreText(score: number | null | undefined, riskLevel: string | null | undefined): { text: string; tone: BadgeTone } | null {
  const band = riskBand(riskLevel);
  if (!band || typeof score !== 'number' || !Number.isFinite(score)) return null;
  return { text: `${band.label} · ${Math.round(Math.min(100, Math.max(0, score)))}`, tone: `risk-${band.tone}` };
}

/** Text of the last scheduled refresh of an item (SPEC-FDE 010, E7). */
export function refreshSummary(item: Pick<WatchlistItem, 'lastCheckedAt' | 'lastStatus' | 'lastThreatScore' | 'lastRiskLevel'>): RefreshSummary {
  const checkedAt = item.lastCheckedAt && Number.isFinite(Date.parse(item.lastCheckedAt)) ? item.lastCheckedAt : null;
  const score = scoreText(item.lastThreatScore, item.lastRiskLevel);
  switch (item.lastStatus) {
    case 'assessed':
      return score ? { label: score.text, tone: score.tone, detail: null, checkedAt } : { label: 'Dados insuficientes', tone: 'neutral', detail: null, checkedAt };
    case 'stale':
      return score
        ? { label: score.text, tone: score.tone, detail: 'Fontes indisponíveis: resultado anterior, do cache.', checkedAt }
        : { label: 'Dados insuficientes', tone: 'neutral', detail: null, checkedAt };
    case 'insufficient_data':
      return { label: 'Dados insuficientes', tone: 'neutral', detail: null, checkedAt };
    case 'unavailable':
      return { label: 'Fontes indisponíveis na última reavaliação', tone: 'warning', detail: score ? `Último resultado: ${score.text}` : null, checkedAt };
    case 'unsupported':
      return { label: 'Email: integração ainda indisponível', tone: 'neutral', detail: null, checkedAt: null };
    case 'invalid':
      return { label: 'Indicador não pode ser consultado', tone: 'warning', detail: null, checkedAt: null };
    default:
      return { label: 'Ainda não reavaliado', tone: 'neutral', detail: null, checkedAt: null };
  }
}

/** Puts an item back at `index` (clamped), replacing nothing; used to undo a removal or a failed DELETE (F5.4). */
export function restoreItem(items: readonly WatchlistItem[], item: WatchlistItem, index: number): WatchlistItem[] {
  if (items.some(current => current.id === item.id)) return [...items];
  const position = Math.min(Math.max(0, index), items.length);
  return [...items.slice(0, position), item, ...items.slice(position)];
}
