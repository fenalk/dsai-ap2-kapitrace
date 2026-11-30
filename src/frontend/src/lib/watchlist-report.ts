// Pure rules of the watchlist PDF report (SPEC-FDE 012, E4): no React, no I/O.
import type { BadgeTone } from '../components/ui/Badge';
import { providerName, statusLabels } from './lookup-messages';
import { riskBand } from './lookup-result';

export type ReportType = 'ip' | 'domain' | 'hash';
export const REPORT_TYPES: readonly ReportType[] = ['ip', 'domain', 'hash'];
export const reportTypeLabels: Record<ReportType, string> = { ip: 'IP', domain: 'Domínio', hash: 'Hash' };

export interface ReportItem {
  id: string;
  indicator: string;
  type: ReportType;
  addedAt: string;
  reportStatus: 'assessed' | 'stale' | 'no_data' | 'invalid';
  origin: 'cache' | 'refresh' | null;
  threatScore: number | null;
  riskLevel: string | null;
  confidencePercentage: number | null;
  sources: { name: string; status: string }[] | null;
  partial: boolean;
  stale: boolean;
  evaluatedAt: string | null;
  expiresAt: string | null;
  lastRefresh: { checkedAt: string | null; status: string | null };
}
export interface WatchlistReport {
  generatedAt: string;
  user: { email: string };
  filters: { types: ReportType[] };
  limit: number;
  totalMatching: number;
  truncated: boolean;
  excludedEmail: number;
  summary: { byType: Record<ReportType, number>; byRisk: Record<string, number>; noData: number; invalid: number };
  items: ReportItem[];
}

const isReportType = (value: string): value is ReportType => (REPORT_TYPES as readonly string[]).includes(value);

/** Types preselected from `?types=` (the watchlist screen filter); anything unknown or empty means all. */
export function typesFromParam(raw: string | null | undefined): ReportType[] {
  if (!raw || raw === 'all') return [...REPORT_TYPES];
  const parts = raw.split(',').map(part => part.trim().toLowerCase()).filter(isReportType);
  return parts.length ? REPORT_TYPES.filter(type => parts.includes(type)) : [...REPORT_TYPES];
}

/** Value of `types` sent to the API: "all" for the three types, otherwise a comma list in canonical order. */
export function typesQuery(selected: readonly ReportType[]): string {
  const ordered = REPORT_TYPES.filter(type => selected.includes(type));
  return ordered.length === REPORT_TYPES.length ? 'all' : ordered.join(',');
}

/** Checks or unchecks one type, keeping the canonical order. */
export function toggleType(selected: readonly ReportType[], type: ReportType): ReportType[] {
  return REPORT_TYPES.filter(entry => entry === type ? !selected.includes(entry) : selected.includes(entry));
}

/** "Todos" checks the three types, or unchecks all when they are already checked. */
export function toggleAll(selected: readonly ReportType[]): ReportType[] {
  return selected.length === REPORT_TYPES.length ? [] : [...REPORT_TYPES];
}

/** Validation shown before calling the API; null when the selection can be sent. */
export function selectionError(selected: readonly ReportType[]): string | null {
  return selected.length === 0 ? 'Selecione pelo menos um tipo.' : null;
}

/** "Todos (IP, Domínio, Hash)" or the chosen types. */
export function filtersLabel(types: readonly ReportType[]): string {
  const labels = REPORT_TYPES.filter(type => types.includes(type)).map(type => reportTypeLabels[type]).join(', ');
  return types.length === REPORT_TYPES.length ? `Todos (${labels})` : labels;
}

/** Main result text: "Alto · 85", "Sem dados" or "Indicador não pode ser consultado". Never "0" for missing data. */
export function resultLabel(item: Pick<ReportItem, 'reportStatus' | 'threatScore' | 'riskLevel'>): { text: string; tone: BadgeTone } {
  if (item.reportStatus === 'invalid') return { text: 'Indicador não pode ser consultado', tone: 'warning' };
  const band = riskBand(item.riskLevel);
  if (item.reportStatus === 'no_data' || !band || typeof item.threatScore !== 'number' || !Number.isFinite(item.threatScore)) return { text: 'Sem dados', tone: 'neutral' };
  return { text: `${band.label} · ${Math.round(Math.min(100, Math.max(0, item.threatScore)))}`, tone: `risk-${band.tone}` };
}

/** "80%" or "—" when the confidence is not available. */
export function confidenceLabel(value: number | null): string {
  return typeof value === 'number' && Number.isFinite(value) ? `${Math.round(Math.min(100, Math.max(0, value)))}%` : '—';
}

/**
 * Sources grouped by status, in order of first appearance ("Consultada: AbuseIPDB, VirusTotal"), so seven providers
 * fit in a few lines; null when the report has no source list for the item.
 */
export function sourceLabels(sources: ReportItem['sources']): string[] | null {
  if (!sources) return null;
  const groups = new Map<string, string[]>();
  for (const source of sources) {
    const label = statusLabels[source.status] ?? source.status;
    groups.set(label, [...(groups.get(label) ?? []), providerName(source.name)]);
  }
  return [...groups].map(([label, names]) => `${label}: ${names.join(', ')}`);
}

/** Marks next to the result: "Desatualizado" (stale) and "Parcial" (partial). */
export function itemMarks(item: Pick<ReportItem, 'stale' | 'partial' | 'reportStatus'>): string[] {
  const marks: string[] = [];
  if (item.stale || item.reportStatus === 'stale') marks.push('Desatualizado');
  if (item.partial) marks.push('Parcial');
  return marks;
}

/** Explains a result that came from the scheduled refresh instead of the cache (D2 = A). */
export function originNote(item: Pick<ReportItem, 'origin'>): string | null {
  return item.origin === 'refresh' ? 'Da reavaliação agendada; fontes e confiança não disponíveis.' : null;
}

/** "200 de 340 itens; refine o filtro.", or null when nothing was cut. */
export function truncationNotice(report: Pick<WatchlistReport, 'truncated' | 'limit' | 'totalMatching'>): string | null {
  return report.truncated ? `${report.limit} de ${report.totalMatching} itens; refine o filtro.` : null;
}

/** Line about the email items left out, or null when there is none. */
export function emailNotice(excludedEmail: number): string | null {
  if (excludedEmail <= 0) return null;
  return `${excludedEmail} ${excludedEmail === 1 ? 'item de email ficou' : 'itens de email ficaram'} fora do relatório (Email: integração ainda indisponível).`;
}

/** Totals shown in the header, in a fixed order; "Sem dados" and invalid items never count as low risk. */
export function summaryLines(summary: WatchlistReport['summary']): { label: string; value: number }[] {
  return [
    ...(['LOW', 'SUSPICIOUS', 'HIGH', 'CRITICAL'] as const).map(level => ({ label: riskBand(level)!.label, value: summary.byRisk[level] ?? 0 })),
    { label: 'Sem dados', value: summary.noData },
    { label: 'Não consultáveis', value: summary.invalid },
  ];
}

/** Document title while the report is open; the browser suggests it as the PDF file name. Local date. */
export function reportDocumentTitle(generatedAt: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `KapiTrace - relatório da watchlist - ${generatedAt.getFullYear()}-${pad(generatedAt.getMonth() + 1)}-${pad(generatedAt.getDate())}`;
}

export const REPORT_FOOTER = 'Sem dados não significa indicador limpo. O relatório usa só resultados já coletados e não consulta os provedores.';

/** Address of the report page with the watchlist screen filter preselected. */
export function reportHref(filter: string): string {
  return isReportType(filter) ? `/dashboard/relatorio?types=${filter}` : '/dashboard/relatorio';
}

/** Why the "Relatório PDF" button is disabled on the watchlist screen (E5), or null when a report can be made. */
export function reportUnavailableReason(items: readonly { itemType: string }[]): string | null {
  if (items.length === 0) return 'A watchlist está vazia.';
  return items.some(item => isReportType(item.itemType)) ? null : 'O relatório não inclui email: integração ainda indisponível.';
}

export const PRINT_UNAVAILABLE = 'Este navegador não abriu a janela de impressão. Use o menu do navegador (Imprimir) e escolha "Salvar como PDF".';

/** Opens the print dialog; returns the message to show when printing is missing or blocked, or null on success. */
export function openPrintDialog(target: { print?: unknown }): string | null {
  if (typeof target.print !== 'function') return PRINT_UNAVAILABLE;
  try { (target.print as () => void).call(target); return null; } catch { return PRINT_UNAVAILABLE; }
}
