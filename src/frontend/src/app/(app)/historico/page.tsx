'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { getSessionEmail } from '@/lib/session';
import {
  HISTORY_FOOTER, HISTORY_LIMIT, filterHistory, historyDocumentTitle, historyFilterLabel, historyFilters, historyLimitNotice,
  historyResultLabel, historySourceLabel, historyTypeLabel, type HistoryFilter, type HistoryItem
} from '@/lib/history-report';
import { openPrintDialog } from '@/lib/watchlist-report';
import RequireSession from '@/components/RequireSession';
import Alert from '@/components/ui/Alert';
import Badge from '@/components/ui/Badge';
import { Button, ButtonLink } from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import EmptyState from '@/components/ui/EmptyState';
import Icon from '@/components/ui/Icon';
import Skeleton from '@/components/ui/Skeleton';

const dateTimeFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const fullDateTimeFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeStyle: 'long' });
const message = (failure: unknown): string => failure instanceof Error ? failure.message : 'Falha ao carregar o histórico';

function DateText({ iso }: { iso: string }) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return <span className="text-dim">—</span>;
  return <time dateTime={iso}>{dateTimeFormat.format(date)}</time>;
}

function HistoryContent() {
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [generatedAt, setGeneratedAt] = useState<Date | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [printError, setPrintError] = useState('');

  useEffect(() => {
    let active = true;
    api<{ items?: HistoryItem[] }>(`/api/history?limit=${HISTORY_LIMIT}`)
      .then(data => { if (active) { setItems(Array.isArray(data.items) ? data.items : []); setGeneratedAt(new Date()); setEmail(getSessionEmail()); setError(''); } })
      .catch(failure => { if (active) setError(message(failure)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reloadKey]);

  // The title is the file name the browser suggests when saving the PDF; restored when the page closes.
  useEffect(() => {
    if (!generatedAt) return;
    const previous = document.title;
    document.title = historyDocumentTitle(generatedAt);
    return () => { document.title = previous; };
  }, [generatedAt]);

  const visible = filterHistory(items, filter);
  const limitNotice = historyLimitNotice(items.length);

  return <div className="page-content report-page">
    <div className="page-header report-controls">
      <div><h1>Histórico de consultas</h1><p>As consultas feitas na sua conta, da mais recente para a mais antiga.</p></div>
      <ButtonLink href="/lookup" variant="secondary"><Icon name="search" />Consultar indicador</ButtonLink>
    </div>

    {loading && <Card className="report-controls" aria-hidden="true"><Skeleton height={18} /><Skeleton height={18} /></Card>}
    {loading && <p className="visually-hidden" role="status">Carregando histórico…</p>}

    {!loading && error && <Alert tone="danger" title="Não foi possível carregar o histórico" data-testid="history-error">
      <p>{error}</p>
      <Button variant="secondary" size="sm" onClick={() => { setLoading(true); setError(''); setReloadKey(key => key + 1); }}><Icon name="refresh" />Tentar novamente</Button>
    </Alert>}

    {!loading && !error && items.length === 0 && <Card>
      <EmptyState icon="inbox" title="Nenhuma consulta registrada" action={<ButtonLink href="/lookup"><Icon name="search" />Consultar indicador</ButtonLink>}>
        As consultas que você fizer aparecem aqui.
      </EmptyState>
    </Card>}

    {!loading && !error && items.length > 0 && <>
      <Card className="report-controls">
        <div className="report-form">
          <fieldset className="type-picker">
            <legend className="visually-hidden">Filtrar por tipo</legend>
            {historyFilters.map(option => (
              <label key={option.value} className={option.value === filter ? 'type-chip selected' : 'type-chip'}>
                <input type="radio" name="history-filter" value={option.value} checked={option.value === filter} onChange={() => setFilter(option.value)} data-testid={`history-filter-${option.value}`} />
                {option.label}
              </label>
            ))}
          </fieldset>
          {printError && <p className="field-error" role="alert">{printError}</p>}
          <div className="cluster">
            <Button variant="secondary" onClick={() => setPrintError(openPrintDialog(window) ?? '')} data-testid="history-print"><Icon name="printer" />Salvar em PDF</Button>
          </div>
          <p className="text-muted report-hint">Na janela de impressão, escolha &quot;Salvar como PDF&quot; como destino.</p>
        </div>
      </Card>

      <article className="report" data-testid="history-report" aria-labelledby="history-title">
        <header className="report-header">
          <h2 id="history-title">Histórico de consultas</h2>
          <dl className="report-meta">
            <div><dt>Usuário</dt><dd>{email ?? '—'}</dd></div>
            <div><dt>Gerado em</dt><dd>{generatedAt ? fullDateTimeFormat.format(generatedAt) : '—'}</dd></div>
            <div><dt>Filtro</dt><dd data-testid="history-filter-label">{historyFilterLabel(filter)}</dd></div>
            <div><dt>Consultas</dt><dd data-testid="history-count">{visible.length}</dd></div>
          </dl>
          {limitNotice && <p className="report-notice" data-testid="history-limit">{limitNotice}</p>}
        </header>

        {visible.length === 0
          ? <p className="text-muted">Nenhuma consulta deste tipo.</p>
          : <table className="report-table" data-testid="history-table">
            <colgroup>
              <col className="history-col-date" /><col className="history-col-type" /><col className="history-col-indicator" />
              <col className="history-col-result" /><col className="history-col-source" />
            </colgroup>
            <thead><tr><th scope="col">Data</th><th scope="col">Tipo</th><th scope="col">Indicador</th><th scope="col">Resultado</th><th scope="col">Origem</th></tr></thead>
            <tbody>
              {visible.map(item => {
                const result = historyResultLabel(item);
                return <tr key={item.id} data-testid="history-item" data-type={item.type} data-result={item.result}>
                  <td><DateText iso={item.createdAt} /></td>
                  <td>{historyTypeLabel(item.type)}</td>
                  <td className="report-indicator"><code>{item.indicator}</code></td>
                  <td>
                    <div className="report-result">
                      <Badge tone={result.tone}>{result.text}</Badge>
                      {item.result === 'stale' && <span className="report-mark">Desatualizado</span>}
                    </div>
                  </td>
                  <td>{historySourceLabel(item.source)}</td>
                </tr>;
              })}
            </tbody>
          </table>}

        <footer className="report-footer"><p>{HISTORY_FOOTER}</p></footer>
      </article>
    </>}
  </div>;
}

export default function HistoryPage() {
  return <RequireSession><HistoryContent /></RequireSession>;
}
