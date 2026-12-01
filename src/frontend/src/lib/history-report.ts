// Pure rules of the lookup history page (SPEC-FDE 015): no React, no I/O.
import type { BadgeTone } from '../components/ui/Badge';
import { riskBand } from './lookup-result';
import { reportTypeLabels, type ReportType } from './watchlist-report';

export const HISTORY_LIMIT = 100;
export type HistoryFilter = 'all' | ReportType;
export const historyFilters: { value: HistoryFilter; label: string }[] = [
  { value: 'all', label: 'Todos' },
  { value: 'ip', label: 'IP' },
  { value: 'domain', label: 'Domínio' },
  { value: 'hash', label: 'Hash' },
];

export interface HistoryItem {
  id: string;
  createdAt: string;
  type: ReportType;
  indicator: string;
  result: 'assessed' | 'stale' | 'insufficient_data' | 'unavailable';
  source: 'api' | 'cache' | null;
  threatScore: number | null;
  riskLevel: string | null;
}

/** Items of the chosen type, keeping the API order (newest first). */
export function filterHistory(items: readonly HistoryItem[], filter: HistoryFilter): HistoryItem[] {
  return filter === 'all' ? [...items] : items.filter(item => item.type === filter);
}

/** "Alto · 85", "Sem dados" or "Fontes indisponíveis". Never "0" for a missing metric. */
export function historyResultLabel(item: Pick<HistoryItem, 'result' | 'threatScore' | 'riskLevel'>): { text: string; tone: BadgeTone } {
  if (item.result === 'unavailable') return { text: 'Fontes indisponíveis', tone: 'warning' };
  // No valid metric: never a score, whatever else the row carries. A real 0 from evidence (assessed/stale) stays.
  if (item.result === 'insufficient_data') return { text: 'Sem dados', tone: 'neutral' };
  const band = riskBand(item.riskLevel);
  if (!band || typeof item.threatScore !== 'number' || !Number.isFinite(item.threatScore)) return { text: 'Sem dados', tone: 'neutral' };
  return { text: `${band.label} · ${Math.round(Math.min(100, Math.max(0, item.threatScore)))}`, tone: `risk-${band.tone}` };
}

/** "Consulta nova", "Do cache" or "—". */
export function historySourceLabel(source: HistoryItem['source']): string {
  return source === 'api' ? 'Consulta nova' : source === 'cache' ? 'Do cache' : '—';
}

/** Display name of a type. */
export const historyTypeLabel = (type: string): string => (reportTypeLabels as Record<string, string>)[type] ?? type;

/** Header text of the filter. */
export function historyFilterLabel(filter: HistoryFilter): string {
  return filter === 'all' ? 'Todos (IP, Domínio, Hash)' : historyTypeLabel(filter);
}

/** Notice when the API returned its maximum: older lookups are not in the report. */
export function historyLimitNotice(loaded: number): string | null {
  return loaded >= HISTORY_LIMIT ? `Mostrando só as ${HISTORY_LIMIT} consultas mais recentes.` : null;
}

/** Document title while the page is open; the browser suggests it as the PDF file name. Local date. */
export function historyDocumentTitle(generatedAt: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `KapiTrace - histórico de consultas - ${generatedAt.getFullYear()}-${pad(generatedAt.getMonth() + 1)}-${pad(generatedAt.getDate())}`;
}

export const HISTORY_FOOTER = 'Resultados registrados no momento de cada consulta. Sem dados não significa indicador limpo.';
