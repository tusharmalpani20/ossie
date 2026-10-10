import { Component, lazy, Suspense, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import {
  validateDocumentLinkAnalyticsDateRange,
  type ProjectDocumentAnalyticsQuery, type ProjectDocumentAnalyticsLink, type ProjectDocumentAnalytics,
  type ProjectAnalyticsQuery, type ProjectAnalyticsLink, type ProjectAnalytics,
} from '@ossie/shared';
import { Button } from '@ossie/ui/components/button';
import { Field, fieldDescription } from '@ossie/ui/components/field';
import { Input } from '@ossie/ui/components/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ossie/ui/components/select';
import { EmptyStateIllustration } from '@ossie/ui/components/empty-state-illustration';
import type { AnalyticsRollupView } from './analytics-rollup-controller';
import './document-link-analytics.css';
import './project-document-analytics.css';

const TimeSeriesChart = lazy(() => import('@ossie/ui/components/time-series-chart').then(module => ({ default: module.TimeSeriesChart })));

// Chart loading is optional presentation: its failure must not hide verified totals or the table.
class ChartBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? <p role="status">The chart is unavailable. View the data table below for daily counts.</p> : this.props.children;
  }
}

type Query = ProjectDocumentAnalyticsQuery & { kind?: ProjectAnalyticsQuery['kind'] };
type Receipt = (ProjectDocumentAnalytics | ProjectAnalytics) & { content?: { title: string } };
type Row = ProjectDocumentAnalyticsLink | ProjectAnalyticsLink;
export type ReportingAdapter<Q extends Query, R extends Receipt> = {
  defaultQuery(): Q;
  validateQuery(value: unknown): Q | null;
  create(projectId: string, contentId: string | undefined, changed: () => void, accessLost: () => void): {
    view: AnalyticsRollupView<Q, R>; load(query?: Q): Promise<void>; dispose(): void;
  };
};
type Props<Q extends Query, R extends Receipt> = {
  mode: 'document' | 'demo' | 'document-project' | 'project'; adapter: ReportingAdapter<Q,R>;
  projectId: string; contentId?: string; backLabel?: string; initialQuery?: Q;
  onBack(): void; onContents(): void; onProjectAnalytics?(): void;
  onContent?(row: Row, query: Q): void;
  onLink(row: Row, query: Q): void;
  onQueryChange(query: Q): void; onAccessLost(): void;
};
const rowTitle = (row: Row) => 'documentTitle' in row ? row.documentTitle : row.contentTitle;
const queryKey = (query: Query) => `${query.from}/${query.to}/${query.status}/${query.page}/${query.kind ?? ''}`;
const count = (value: number) => value.toLocaleString();
const statuses = [
  { value: 'all', label: 'All Document Links' }, { value: 'active', label: 'Active Links' },
  { value: 'revoked', label: 'Revoked Links' }, { value: 'expired', label: 'Expired Links' },
] as const;
function linkStatus(row: Row, asOf: string) {
  return row.link.revokedAt ? 'Revoked' : row.link.expiresAt && Date.parse(row.link.expiresAt) <= Date.parse(asOf) ? 'Expired' : 'Active';
}
function emptyView<Q extends Query, R extends Receipt>(query: Q): AnalyticsRollupView<Q,R> {
  return { data: null, query, loading: true, error: '', denied: false, verified: false };
}

export function AnalyticsReportingView<Q extends Query, R extends Receipt>(props: Props<Q,R>) {
  const documentScope = props.mode === 'document' || props.mode === 'demo';
  const demoScope = props.mode === 'demo', neutralProject = props.mode === 'project';
  const contentLabel = demoScope ? 'Demo' : 'Document';
  const unit = demoScope ? 'Screen' : 'Step';
  const contentsLabel = neutralProject ? 'Documents & Demos' : demoScope ? 'Demo & Share' : 'Documents & Share';
  const linkLabel = neutralProject ? 'Links' : `${contentLabel} Links`;
  const options = statuses.map(option => option.value === 'all' ? { ...option, label: `All ${linkLabel}` } : option);
  const scopeKey = `${props.mode}/${props.projectId}/${props.contentId ?? ''}`;
  const backLabel = props.backLabel ?? (documentScope ? `Back to ${contentLabel}` : 'Back to Project');
  const id = useId(), defaultQuery = useRef<Q>(props.adapter.defaultQuery());
  const initial = props.adapter.validateQuery(props.initialQuery) ?? defaultQuery.current;
  const initialKey = queryKey(initial);
  const [viewScope, setViewScope] = useState(scopeKey);
  const [storedView, setView] = useState<AnalyticsRollupView<Q,R>>(() => emptyView<Q,R>(initial));
  const previousInitialKey=useRef(initialKey);
  const requestedKey=queryKey(storedView.query);
  // A changed external URL must never paint the previous query's private receipt.
  // Locally issued filters remain usable when no initialQuery prop is supplied.
  const view = viewScope === scopeKey && (previousInitialKey.current === initialKey || requestedKey === initialKey)
    ? storedView : emptyView(initial);
  const [from, setFrom] = useState(initial.from), [to, setTo] = useState(initial.to);
  const [kind, setKind] = useState<ProjectAnalyticsQuery['kind']>(initial.kind ?? 'all');
  const [status, setStatus] = useState<ProjectDocumentAnalyticsQuery['status']>(initial.status), [dateError, setDateError] = useState('');
  const fromInput = useRef<HTMLInputElement>(null), toInput = useRef<HTMLInputElement>(null);
  const section = useRef<HTMLElement>(null), heading = useRef<HTMLHeadingElement>(null);
  const resultsHeading = useRef<HTMLHeadingElement>(null), focusPageResults = useRef(false);
  const runtime = useRef<ReturnType<ReportingAdapter<Q,R>['create']> | null>(null), callbacks = useRef(props);
  callbacks.current = props;

  useEffect(() => {
    let mounted = true;
    const controller = props.adapter.create(props.projectId, props.contentId,
      () => { if (mounted) setView({ ...controller.view }); }, () => { if (mounted) callbacks.current.onAccessLost(); });
    runtime.current = controller; setViewScope(scopeKey); focusPageResults.current = false;
    // Content drilldowns reveal their heading; sidebar navigation preserves the
    // workspace position rather than scrolling the page past the app header.
    if (!neutralProject) section.current?.scrollIntoView({ block: 'start' });
    heading.current?.focus({ preventScroll: true });
    setFrom(initial.from); setTo(initial.to); setStatus(initial.status); setKind(initial.kind ?? 'all'); setDateError('');
    void controller.load(initial);
    const refresh = () => {
      if (document.visibilityState === 'visible' && !controller.view.loading) void controller.load();
    };
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener('focus', refresh); window.addEventListener('online', refresh); document.addEventListener('visibilitychange', refresh);
    return () => {
      mounted = false; controller.dispose(); window.clearInterval(timer);
      window.removeEventListener('focus', refresh); window.removeEventListener('online', refresh); document.removeEventListener('visibilitychange', refresh);
      if (runtime.current === controller) runtime.current = null;
    };
  }, [props.projectId, props.contentId, props.adapter, neutralProject]);

  useEffect(() => {
    previousInitialKey.current=initialKey;
    const controller = runtime.current;
    if (!controller || JSON.stringify(controller.view.query) === JSON.stringify(initial)) return;
    // External Back/Forward query changes load once. A user-issued load updates
    // controller.query before replacing the URL, so its echo does not fetch twice.
    setFrom(initial.from); setTo(initial.to); setStatus(initial.status); setKind(initial.kind ?? 'all'); setDateError('');
    void controller.load(initial);
  }, [props.projectId, props.contentId, props.adapter, initialKey]);

  function load(query: Q) {
    focusPageResults.current = !!runtime.current && query.page !== runtime.current.view.query.page;
    void runtime.current?.load(query);
    callbacks.current.onQueryChange(query);
  }
  function apply(event: React.FormEvent) {
    event.preventDefault();
    const range = validateDocumentLinkAnalyticsDateRange({ from, to });
    if (!range) {
      setDateError('Choose valid UTC dates from 1970 onward, in order, covering at most 366 days.');
      (validateDocumentLinkAnalyticsDateRange({ from, to: from }) ? toInput : fromInput).current?.focus();
      return;
    }
    const query = props.adapter.validateQuery({ ...range, status, page: 1, ...(neutralProject ? { kind } : {}) });
    if (!query) { setDateError('Choose a valid status and content type.'); return; }
    setDateError(''); load(query);
  }
  const data = view.verified && !view.loading && !view.error ? view.data : null;
  useEffect(() => {
    if (data && focusPageResults.current) {
      focusPageResults.current = false;
      resultsHeading.current?.focus();
    }
  }, [data]);
  const unavailable = view.loading ? 'Loading analytics' : view.error ? 'Temporarily unavailable' : '';
  const viewsMetric = { label: 'Views', value: data ? count(data.views) : '—', note: data ? `${data.views >= data.previousViews ? '+' : '−'}${count(Math.abs(data.views - data.previousViews))} vs previous ${data.dailyViews.length} UTC days (${count(data.previousViews)} views)` : unavailable };
  const completedMetric = { label: 'Completed', value: data ? count(data.completed) : '—', note: data ? demoScope ? 'Visits that used an explicit Finish Guide' : neutralProject ? 'Document final Step or Demo Finish Guide' : 'Visits that reached the final Step' : unavailable };
  const metrics = documentScope ? [
    viewsMetric,
    { label: 'Started', value: data ? count(data.started) : '—', note: data ? `Visits that reached any ${unit}` : unavailable },
    { label: 'Completion', value: data?.completionRate != null ? `${(data.completionRate * 100).toLocaleString(undefined, { maximumFractionDigits: 1 })}%` : '—', note: data ? data.completionRate === null ? 'No started visits to compare' : `${count(data.completed)} completed / ${count(data.started)} started` : unavailable },
    completedMetric,
  ] : [
    viewsMetric,
    completedMetric,
    { label: 'Active Links', value: data ? count(data.activeLinks) : '—', note: data ? `Currently active matching ${linkLabel}` : unavailable },
    { label: neutralProject ? 'Linked content' : 'Linked Documents', value: data ? count('linkedContents' in data ? data.linkedContents : data.linkedDocuments) : '—', note: data ? neutralProject ? 'Distinct Documents and Demos with a matching Link' : 'Distinct Documents with a matching Link' : unavailable },
  ];
  const errorPanel = view.error && <div className="analytics-panel analytics-error project-analytics-state" role="alert"><EmptyStateIllustration kind="offline" /><div>
    <h2>{documentScope ? `Couldn’t load ${contentLabel} analytics` : 'Couldn’t load analytics'}</h2><p>{view.error}</p><Button onClick={() => void runtime.current?.load()}>Retry analytics</Button>
    <p>A dash means analytics are unavailable; it does not mean zero visits.</p></div></div>;
  if (view.denied) return <section className="document-link-analytics project-document-analytics">
    <h1>Analytics unavailable</h1>
    <div className="analytics-panel analytics-unavailable"><EmptyStateIllustration kind="permission" />
      <h2>Analytics aren’t available to this account</h2><p>We can’t show these analytics or Link details with your current access.</p>
      <Button onClick={props.onBack}>{backLabel}</Button>
    </div>
  </section>;
  return <section ref={section} className="document-link-analytics project-document-analytics" aria-busy={view.loading}>
    <header className="analytics-heading"><div>{!neutralProject && <Button variant="neutral" onClick={props.onBack}>← {backLabel}</Button>}
      <h1 className={neutralProject ? "workspace-page-title" : undefined} ref={heading} tabIndex={-1}>{documentScope ? data?.content?.title ?? `${contentLabel} analytics` : neutralProject ? 'Project analytics overview' : 'Document analytics overview'}</h1>
      <p className={neutralProject ? "workspace-page-subtitle" : undefined}>{documentScope ? `Totals across this ${contentLabel}’s matching Links and embeds.` : neutralProject ? 'Project results from public Document and Demo Links and embeds.' : 'Project results from public Document Links and embeds.'}</p></div>
      <div className="analytics-actions">{props.onProjectAnalytics && <Button variant="neutral" onClick={props.onProjectAnalytics}>Project analytics →</Button>}<Button variant="neutral" disabled={view.loading} onClick={() => void runtime.current?.load()}>Refresh analytics</Button>
        <Button variant="neutral" onClick={props.onContents}>{contentsLabel} →</Button></div>
    </header>
    <form className={`project-analytics-filters${neutralProject ? " project-analytics-filters-kind" : ""}`} onSubmit={apply} noValidate>
      {dateError && <p className="ossie-alert project-analytics-date-error" role="alert">Check the date range. {dateError}</p>}
      <Field id={`${id}-from`} label="From (UTC)" error={dateError || undefined}><Input ref={fromInput} id={`${id}-from`} type="date" min="1970-01-01" max="9999-12-31" value={from} onChange={event => setFrom(event.target.value)} aria-invalid={!!dateError} aria-describedby={fieldDescription(`${id}-from`, undefined, dateError)} /></Field>
      <Field id={`${id}-to`} label="To (UTC)"><Input ref={toInput} id={`${id}-to`} type="date" min="1970-01-01" max="9999-12-31" value={to} onChange={event => setTo(event.target.value)} aria-invalid={!!dateError} aria-describedby={dateError ? `${id}-from-error` : undefined} /></Field>
      <Field id={`${id}-status`} label="Link status"><Select value={status} onValueChange={value => { if (options.some(option => option.value === value)) setStatus(value as typeof status); }}>
        <SelectTrigger id={`${id}-status`} aria-label="Link status"><SelectValue>{options.find(option => option.value === status)?.label}</SelectValue></SelectTrigger>
        <SelectContent>{options.map(option => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
      </Select></Field>
      {neutralProject && <Field id={`${id}-kind`} label="Content type"><Select value={kind} onValueChange={value => { if (value === 'all' || value === 'document' || value === 'demo') setKind(value); }}>
        <SelectTrigger id={`${id}-kind`}><SelectValue>{kind === 'all' ? 'All content' : kind === 'document' ? 'Documents' : 'Demos'}</SelectValue></SelectTrigger>
        <SelectContent><SelectItem value="all">All content</SelectItem><SelectItem value="document">Documents</SelectItem><SelectItem value="demo">Demos</SelectItem></SelectContent>
      </Select></Field>}
      <Button type="submit">Apply filters</Button>
    </form>
    <p className="analytics-range">Selected cohort: {view.query.from}–{view.query.to}, inclusive UTC days. {options.find(option => option.value === view.query.status)?.label}.{neutralProject && ` Content type: ${view.query.kind === 'all' ? 'All content' : view.query.kind === 'document' ? 'Documents' : 'Demos'}.`}</p>

    {view.loading && <p role="status">Loading confirmed {documentScope ? contentLabel : 'Project'} analytics. Totals and rows are unavailable until the response is confirmed.</p>}
    {!documentScope && errorPanel}
    <div className="analytics-metrics">{metrics.map((metric, index) => <article className={`analytics-metric analytics-metric-${index}`} key={metric.label}>
      <h2>{metric.label}</h2>{view.loading ? <span className="analytics-skeleton analytics-value-skeleton" aria-hidden="true" /> : <strong>{metric.value}</strong>}<p>{metric.note}</p>
    </article>)}</div>
    {documentScope && data && <p className="analytics-range">{count(data.activeLinks)} active Links · {count(data.totalLinks)} total matching Links · status confirmed as of <time dateTime={data.asOf}>{new Date(data.asOf).toLocaleString(undefined, { timeZone: 'UTC' })} UTC</time>.</p>}
    {documentScope && errorPanel}
    {data?.totalLinks === 0 && <div className="analytics-panel project-analytics-state"><EmptyStateIllustration kind="analytics" /><div>
      <h2>{data.status === 'all' ? documentScope ? `No Links for this ${contentLabel} yet` : neutralProject ? view.query.kind === 'all' ? 'No public Links yet' : `No ${view.query.kind === 'demo' ? 'Demo' : 'Document'} Links yet` : 'No Document Links yet' : `No matching ${linkLabel}`}</h2>
      <p>{data.status === 'all' ? `A published saved copy and a Link created in Share collect public views and ${demoScope ? 'Screen' : neutralProject ? 'Step or Screen' : 'reading'} progress here.` : `No ${linkLabel} have the selected status${neutralProject ? ' and content type' : ''}. Choose another filter or open content to review its Links.`}</p>
      <Button onClick={props.onContents}>Open {contentsLabel}</Button>
    </div></div>}
    {data && data.totalLinks > 0 && data.views === 0 && <div className="analytics-panel analytics-empty"><EmptyStateIllustration kind="analytics" /><div>
      <h2>No views in this date range</h2><p>Matching Links are listed below. Zero is a confirmed measurement for this date and status selection.</p>
    </div></div>}
    <section className="analytics-panel"><h2>Daily views</h2><p>Views per day for the selected period (UTC).</p>
      {data ? <>
        {data.dailyViews.every(day => day.views === 0) && <p className="analytics-zero">No views in this period.</p>}
        <ChartBoundary key={`${data.from}-${data.to}`}><Suspense fallback={<p role="status">Loading chart…</p>}><TimeSeriesChart points={data.dailyViews} label="Daily public views" /></Suspense></ChartBoundary>
        <details className="analytics-disclosure"><summary>View data table</summary><div className="analytics-daily" tabIndex={0} role="region" aria-label={`${documentScope ? contentLabel : 'Project'} daily views table`}><table>
        <caption>Views from {data.from} through {data.to} (UTC)</caption><thead><tr><th scope="col">UTC date</th><th scope="col">Views</th></tr></thead>
        <tbody>{data.dailyViews.map(day => <tr key={day.date}><th scope="row">{day.date}</th><td>{count(day.views)}</td></tr>)}</tbody>
      </table></div></details>
      </> : <p>{view.loading ? 'Loading daily views…' : 'Daily views are unavailable.'}</p>}
    </section>
    <section className="analytics-panel"><h2 ref={resultsHeading} tabIndex={-1}>{view.loading && documentScope ? 'Loading Link results' : 'Results by Link'}</h2><p>Open a Link for its own views, {neutralProject ? 'Step or Screen' : unit} progress and completion.</p>
      {data ? <>
        {data.links.length ? <div className="project-analytics-table" role="region" aria-label={`${linkLabel} results`}><table>
          <caption className="sr-only">{linkLabel} in the selected UTC cohort and current status filter</caption>
          <thead><tr><th scope="col">{documentScope ? 'Link' : neutralProject ? 'Link / Content' : 'Link / Document'}</th><th scope="col">Publication</th><th scope="col">Views</th><th scope="col">Completed</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Analytics actions</span></th></tr></thead>
          <tbody>{data.links.map(row => <tr key={row.link.id}>
            <th scope="row"><strong>{row.link.name}</strong>{!documentScope && <span>{rowTitle(row)}{neutralProject && ` · ${row.link.kind === "demo" ? "Demo" : "Document"}`}</span>}<code>/{row.link.slug}</code></th>
            <td data-label="Publication"><time dateTime={row.publishedAt}>Published {new Date(row.publishedAt).toLocaleString(undefined, { timeZone: 'UTC' })} UTC</time></td>
            <td data-label="Views">{count(row.views)}</td>
            <td data-label="Completed">{count(row.completed)}<span>{row.completionRate === null ? 'No started visits' : `${(row.completionRate * 100).toLocaleString(undefined, { maximumFractionDigits: 1 })}% of ${count(row.started)} started`}</span></td>
            <td data-label="Status"><span className="project-analytics-status">{linkStatus(row, data.asOf)}</span></td>
            <td className="project-analytics-row-actions">
              {!documentScope && props.onContent && <Button variant="neutral" aria-label={`View ${row.link.kind === "demo" ? "Demo" : "Document"} analytics: ${rowTitle(row)}`} onClick={() => props.onContent?.(row, view.query)}>View {row.link.kind === "demo" ? "Demo" : "Document"} summary</Button>}
              <Button variant="neutral" aria-label={`View Link analytics: ${row.link.name}`} onClick={() => props.onLink(row, view.query)}>View Link analytics →</Button>
            </td>
          </tr>)}</tbody>
        </table></div> : <p>{data.totalLinks ? 'There are no Links on this page. Use Previous to return to earlier results.' : 'No matching Links to list.'}</p>}
      </> : view.loading ? <div className="analytics-loading-rows" aria-hidden="true">{[0, 1, 2, 3].map(row => <div key={row}><span className="analytics-skeleton analytics-label-skeleton" /><span className="analytics-skeleton analytics-row-skeleton" /></div>)}</div> : <p>Link results are unavailable.</p>}
      <div className="project-analytics-pagination"><p>{data ? `${count(data.totalLinks)} matching Links · Page ${count(data.page)}${data.links.length ? ` · ${count((data.page - 1) * 25 + 1)}–${count((data.page - 1) * 25 + data.links.length)}` : ''}` : `Page ${count(view.query.page)} · totals unavailable`}</p>
        <div><Button variant="neutral" disabled={view.loading || view.query.page <= 1} onClick={() => load({ ...view.query, page: view.query.page - 1 })}>Previous</Button>
          <Button variant="neutral" disabled={!data || view.loading || data.page * 25 >= data.totalLinks || data.page >= 1000000} onClick={() => load({ ...view.query, page: view.query.page + 1 })}>Next</Button></div>
      </div>
    </section>
    <details className="analytics-panel analytics-disclosure"><summary>About these metrics</summary>
      <p className="project-analytics-help">{neutralProject ? 'Document and Demo totals add independent visits across matching Links; they do not count identified people. Each Link keeps its own Step or Screen progress.' : `${contentLabel} activity only. Totals add independent visits across ${documentScope ? `this ${contentLabel}’s ` : ''}matching Links; they do not count identified people. Each Link keeps its own ${unit} progress.${demoScope ? ' Only an explicit Finish Guide completes a Demo; last-Screen reach and Skip do not.' : ' Demo activity is excluded.'}`}</p>
      <p>{neutralProject ? 'Started means a visit reached any Step or Screen. A Document completes at its final Step; a Demo completes only through an explicit Finish Guide.' : `Started means a visit reached any ${unit}. ${demoScope ? 'Only an explicit Finish Guide completes a visit. The last Screen and Skip alone do not.' : 'Completed means it reached the final Step.'}`} Completion rate divides total completed visits by total started visits, rather than averaging Link percentages.</p>
      <p>{data ? `${count(data.completed)} completed / ${count(data.started)} started visits${data.completionRate === null ? ' · No started visits to compare.' : ` · ${(data.completionRate * 100).toLocaleString(undefined, { maximumFractionDigits: 1 })}% completion.`}` : 'Completion totals are unavailable.'}</p>
      <p>{documentScope ? 'Total and active Links' : neutralProject ? 'Active Links and Linked content' : 'Active Links and Linked Documents'} follow the selected status filter, independently of visit dates. Deleted {neutralProject ? 'Documents and Demos' : `${contentLabel}s`} are excluded.</p>
      {data && <p>Status and current Link totals confirmed as of <time dateTime={data.asOf}>{new Date(data.asOf).toLocaleString(undefined, { timeZone: 'UTC' })} UTC</time>.</p>}
      <p>Counts are estimates. Private previews, known crawlers, prefetches and blocked loads are excluded. Analytics do not retain IP addresses, typed input, referrers or persistent visitor profiles.</p>
    </details>
  </section>;
}
