'use client';
import { Suspense, useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import {
  REPORT_FOOTER, REPORT_TYPES, confidenceLabel, openPrintDialog, emailNotice, filtersLabel, itemMarks, originNote, reportDocumentTitle,
  reportTypeLabels, resultLabel, selectionError, sourceLabels, summaryLines, toggleAll, toggleType, truncationNotice,
  typesFromParam, typesQuery, type ReportType, type WatchlistReport
} from '@/lib/watchlist-report';
import RequireSession from '@/components/RequireSession';
import Alert from '@/components/ui/Alert';
import Badge from '@/components/ui/Badge';
import { Button, ButtonLink } from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import EmptyState from '@/components/ui/EmptyState';
import Icon from '@/components/ui/Icon';

const dateTimeFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const fullDateTimeFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeStyle: 'long' });
const message = (failure: unknown): string => failure instanceof Error ? failure.message : 'Falha ao gerar o relatório';

function DateText({ iso, full = false }: { iso: string | null; full?: boolean }) {
  const date = iso ? new Date(iso) : null;
  if (!date || Number.isNaN(date.getTime())) return <span className="text-dim">—</span>;
  return <time dateTime={iso!}>{(full ? fullDateTimeFormat : dateTimeFormat).format(date)}</time>;
}

/** Printable preview (E4): header, totals, one row per item and the fixed footer. */
function ReportView({ report }: { report: WatchlistReport }) {
  const truncation = truncationNotice(report);
  const email = emailNotice(report.excludedEmail);
  return <article className="report" data-testid="report" aria-labelledby="report-title">
    <header className="report-header">
      <h2 id="report-title">Relatório da watchlist</h2>
      <dl className="report-meta">
        <div><dt>Usuário</dt><dd data-testid="report-user">{report.user.email}</dd></div>
        <div><dt>Gerado em</dt><dd data-testid="report-generated"><DateText iso={report.generatedAt} full /></dd></div>
        <div><dt>Filtros</dt><dd data-testid="report-filters">{filtersLabel(report.filters.types)}</dd></div>
        <div><dt>Itens</dt><dd>{report.items.length}</dd></div>
      </dl>
      <ul className="report-totals" aria-label="Totais por resultado">
        {summaryLines(report.summary).map(line => <li key={line.label}><span>{line.label}</span><strong>{line.value}</strong></li>)}
      </ul>
      {truncation && <p className="report-notice" data-testid="report-truncated">{truncation}</p>}
      {email && <p className="report-notice text-muted" data-testid="report-email">{email}</p>}
    </header>

    {report.items.length === 0
      ? <p className="text-muted" data-testid="report-empty">Nenhum item da watchlist corresponde aos filtros.</p>
      : <table className="report-table" data-testid="report-table">
        <colgroup>
          <col className="report-col-indicator" /><col className="report-col-type" /><col className="report-col-result" />
          <col className="report-col-confidence" /><col className="report-col-sources" /><col className="report-col-date" />
        </colgroup>
        <thead><tr><th scope="col">Indicador</th><th scope="col">Tipo</th><th scope="col">Resultado</th><th scope="col">Confiança</th><th scope="col">Fontes</th><th scope="col">Última avaliação</th></tr></thead>
        <tbody>
          {report.items.map(item => {
            const result = resultLabel(item);
            const sources = sourceLabels(item.sources);
            const note = originNote(item);
            return <tr key={item.id} data-testid="report-item" data-status={item.reportStatus} data-type={item.type}>
              <td className="report-indicator"><code>{item.indicator}</code></td>
              <td>{reportTypeLabels[item.type]}</td>
              <td>
                <div className="report-result">
                  <Badge tone={result.tone}>{result.text}</Badge>
                  {itemMarks(item).map(mark => <span key={mark} className="report-mark" data-testid="report-mark">{mark}</span>)}
                </div>
                {note && <p className="report-note text-dim">{note}</p>}
              </td>
              <td>{confidenceLabel(item.confidencePercentage)}</td>
              <td>{sources ? <ul className="report-sources">{sources.map(source => <li key={source}>{source}</li>)}</ul> : <span className="text-dim">—</span>}</td>
              <td><DateText iso={item.evaluatedAt} /></td>
            </tr>;
          })}
        </tbody>
      </table>}

    <footer className="report-footer"><p>{REPORT_FOOTER}</p></footer>
  </article>;
}

function ReportContent() {
  const params = useSearchParams();
  const [selected, setSelected] = useState<ReportType[]>(() => typesFromParam(params.get('types')));
  const [validation, setValidation] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<WatchlistReport | null>(null);
  const [printError, setPrintError] = useState('');

  // The title is the file name the browser suggests when saving the PDF; restored when the page closes.
  useEffect(() => {
    if (!report) return;
    const previous = document.title;
    document.title = reportDocumentTitle(new Date(report.generatedAt));
    return () => { document.title = previous; };
  }, [report]);

  async function generate(event: FormEvent) {
    event.preventDefault();
    const invalid = selectionError(selected);
    setValidation(invalid ?? '');
    if (invalid) return;
    setLoading(true); setError('');
    try {
      setReport(await api<WatchlistReport>(`/api/watchlist/report?types=${encodeURIComponent(typesQuery(selected))}`));
    } catch (failure) {
      setReport(null);
      setError(message(failure));
    } finally {
      setLoading(false);
    }
  }

  const allChecked = selected.length === REPORT_TYPES.length;
  return <div className="page-content report-page">
    <div className="page-header report-controls">
      <div><h1>Relatório da watchlist</h1><p>Resultados já coletados dos seus indicadores, sem consultar os provedores.</p></div>
      <ButtonLink href="/dashboard" variant="secondary"><Icon name="eye" />Voltar à watchlist</ButtonLink>
    </div>

    <Card className="report-controls">
      <form className="report-form" onSubmit={generate} noValidate>
        <fieldset className="report-types" aria-describedby={validation ? 'report-validation' : undefined}>
          <legend>Tipos no relatório</legend>
          <label className="report-type"><input type="checkbox" checked={allChecked} onChange={() => { setSelected(toggleAll(selected)); setValidation(''); }} data-testid="report-type-all" />Todos</label>
          {REPORT_TYPES.map(type => (
            <label key={type} className="report-type">
              <input type="checkbox" checked={selected.includes(type)} onChange={() => { setSelected(toggleType(selected, type)); setValidation(''); }} data-testid={`report-type-${type}`} />
              {reportTypeLabels[type]}
            </label>
          ))}
        </fieldset>
        {validation && <p id="report-validation" className="field-error" role="alert" data-testid="report-validation">{validation}</p>}
        <div className="cluster">
          <Button type="submit" loading={loading} data-testid="report-generate"><Icon name="file" />Gerar relatório</Button>
          {report && <Button variant="secondary" onClick={() => setPrintError(openPrintDialog(window) ?? '')} data-testid="report-print"><Icon name="printer" />Salvar em PDF</Button>}
        </div>
        {printError && <p className="field-error" role="alert" data-testid="report-print-error">{printError}</p>}
        {report && <p className="text-muted report-hint">Na janela de impressão, escolha &quot;Salvar como PDF&quot; como destino.</p>}
      </form>
    </Card>

    {error && <Alert tone="danger" title="Não foi possível gerar o relatório" data-testid="report-error"><p>{error}</p></Alert>}
    {loading && <p className="visually-hidden" role="status">Gerando relatório…</p>}
    {!report && !error && !loading && <Card className="report-controls">
      <EmptyState icon="file" title="Nenhum relatório gerado">Escolha os tipos e use &quot;Gerar relatório&quot;.</EmptyState>
    </Card>}
    {report && <ReportView report={report} />}
  </div>;
}

export default function ReportPage() {
  return <RequireSession><Suspense fallback={<p role="status">Carregando relatório…</p>}><ReportContent /></Suspense></RequireSession>;
}
