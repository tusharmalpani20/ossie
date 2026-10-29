import { useEffect, useId, useRef, useState } from 'react';
import { defaultDocumentLinkAnalyticsDateRange, publicLinkPath, validateDocumentLinkAnalyticsDateRange, type DocumentLinkAnalyticsDateRange } from '@ossie/shared';
import { Button } from '@ossie/ui/components/button';
import { Field, fieldDescription } from '@ossie/ui/components/field';
import { Input } from '@ossie/ui/components/input';
import { EmptyStateIllustration } from '@ossie/ui/components/empty-state-illustration';
import { DocumentLinkAnalyticsController } from './document-link-analytics-controller';
import { DemoLinkAnalyticsController } from './demo-link-analytics-controller';
import type { DocumentLinkAnalytics, DemoLinkAnalytics } from '@ossie/shared';
import type { LinkAnalyticsController, LinkAnalyticsView } from './link-analytics-controller';
type AnalyticsData = DocumentLinkAnalytics | DemoLinkAnalytics;
type AnalyticsView = LinkAnalyticsView<AnalyticsData>;
import './document-link-analytics.css';

export type ContentLinkAnalyticsCommonProps = { contentId: string; linkId: string; projectId: string; initialRange?: DocumentLinkAnalyticsDateRange; backLabel?: string; onBack(): void; onAccessLost(): void };
const count = (value: number) => value.toLocaleString();
export function ContentLinkAnalytics(props: ContentLinkAnalyticsCommonProps & { contentKind: 'document' | 'demo' }) {
  const contentLabel = props.contentKind === 'document' ? 'Document' : 'Demo';
  const itemLabel = props.contentKind === 'document' ? 'Step' : 'Screen';
  const id = useId(), initialRange = validateDocumentLinkAnalyticsDateRange(props.initialRange) ?? defaultDocumentLinkAnalyticsDateRange();
  const scope = `${props.contentKind}/${props.contentId}/${props.projectId}/${props.linkId}`;
  const [viewScope, setViewScope] = useState(scope);
  const [storedView, setView] = useState<AnalyticsView>({ data: null, range: initialRange, loading: true, error: '', denied: false, verified: false });
  const view: AnalyticsView = viewScope === scope ? storedView : { data: null, range: initialRange, loading: true, error: '', denied: false, verified: false };
  const [from, setFrom] = useState(initialRange.from), [to, setTo] = useState(initialRange.to);
  const [dateError, setDateError] = useState('');
  const fromInput = useRef<HTMLInputElement>(null), toInput = useRef<HTMLInputElement>(null);
  const section = useRef<HTMLElement>(null), heading = useRef<HTMLHeadingElement>(null);
  const controller = useRef<LinkAnalyticsController<AnalyticsData> | null>(null);
  const lost = useRef(props.onAccessLost); lost.current = props.onAccessLost;
  useEffect(() => {
    let active = true;
    const Controller = props.contentKind === 'document' ? DocumentLinkAnalyticsController : DemoLinkAnalyticsController;
    const runtime = new Controller(props.contentId, props.projectId, props.linkId,
      () => { if (active) setView({ ...runtime.view }); }, () => { if (active) lost.current(); });
    controller.current = runtime; setViewScope(scope);
    section.current?.scrollIntoView({ block: 'start' });
    heading.current?.focus({ preventScroll: true });
    setFrom(initialRange.from); setTo(initialRange.to); setDateError('');
    void runtime.load(initialRange);
    const refresh = () => { if (document.visibilityState === 'visible' && !runtime.view.loading) void runtime.load(); };
    const interval = window.setInterval(refresh, 30000);
    window.addEventListener('focus', refresh); window.addEventListener('online', refresh); document.addEventListener('visibilitychange', refresh);
    return () => {
      active = false; runtime.dispose(); window.clearInterval(interval);
      window.removeEventListener('focus', refresh); window.removeEventListener('online', refresh); document.removeEventListener('visibilitychange', refresh);
      if (controller.current === runtime) controller.current = null;
    };
  }, [props.contentKind, props.contentId, props.projectId, props.linkId]);
  const data = view.verified && !view.loading && !view.error ? view.data : null;
  const publication = data && 'publication' in data ? data.publication : null;
  const link = view.denied ? null : view.data?.link;
  const rows = data ? 'screens' in data ? data.screens : data.steps : null;
  const status = !link ? '' : link.revokedAt ? 'Revoked' : link.expiresAt && Date.parse(link.expiresAt) <= Date.now() ? 'Expired' : 'Active';
  const openPath = link && view.verified && status === 'Active' ? publicLinkPath(link.path) : null;
  function openLink() { if (openPath) window.open(window.location.origin + openPath, '_blank', 'noopener,noreferrer'); }
  function applyDates(event: React.FormEvent) {
    event.preventDefault();
    const range = validateDocumentLinkAnalyticsDateRange({ from, to });
    if (!range) {
      setDateError('Choose valid UTC dates from 1970 onward, in order, covering at most 366 days.');
      const validFrom = validateDocumentLinkAnalyticsDateRange({ from, to: from });
      (validFrom ? toInput : fromInput).current?.focus(); return;
    }
    setDateError(''); void controller.current?.load(range);
  }
  if (view.denied) return <section className="document-link-analytics">
    <h1>Analytics unavailable</h1>
    <div className="analytics-panel analytics-unavailable"><EmptyStateIllustration kind="permission" /><h2>Analytics aren’t available to this account</h2><p>We can’t show this page or its Link details with your current access.</p><Button onClick={props.onBack}>{props.backLabel ?? '← Back to Shared Links'}</Button></div>
  </section>;
  const unavailable = view.loading ? 'Loading analytics' : view.error ? 'Temporarily unavailable' : '';
  const metrics = [
    { label: 'Views', value: data ? count(data.views) : '—', note: data ? `${data.views >= data.previousViews ? "+" : "−"}${count(Math.abs(data.views - data.previousViews))} vs previous ${data.dailyViews.length} day${data.dailyViews.length === 1 ? '' : 's'} (${count(data.previousViews)} views)` : unavailable },
    { label: 'Started', value: data ? count(data.started) : '—', note: data ? `Reached any ${itemLabel}` : unavailable },
    { label: 'Completion', value: data && data.completionRate !== null ? `${(data.completionRate * 100).toLocaleString(undefined, { maximumFractionDigits: 1 })}%` : '—', note: data ? `${count(data.completed)} / ${count(data.started)} started visits` : unavailable },
    { label: 'Completed', value: data ? count(data.completed) : '—', note: data ? props.contentKind === 'document' ? 'Reached the final Step' : 'Used an explicit Finish Guide' : unavailable },
  ];
  return <section ref={section} className="document-link-analytics" aria-busy={view.loading}>
    <header className="analytics-heading"><div><Button variant="neutral" onClick={props.onBack}>{props.backLabel ?? '← Back to Links'}</Button><h1 ref={heading} tabIndex={-1}>{link?.name || `${contentLabel} Link analytics`}</h1><p>{link ? `${contentLabel} Link · ${status}` : props.contentKind === 'document' ? 'Views and reading progress for this Document Link' : 'Views and progress for this Demo Link'}</p></div>
      <div className="analytics-actions"><Button variant="neutral" disabled={view.loading} onClick={() => void controller.current?.load()}>Refresh</Button><Button disabled={!openPath} onClick={openLink}>↗ Open Link</Button></div>
    </header>
    {publication && <p className="analytics-range">Publication: {publication.title} · Published {new Date(publication.publishedAt).toLocaleString('en-GB', { timeZone: 'UTC', dateStyle: 'medium', timeStyle: 'short' })} UTC. This Link keeps this immutable copy.</p>}
    <form className="analytics-date-form" onSubmit={applyDates} noValidate>
      {dateError && <p className="ossie-alert analytics-date-error" role="alert">Check the date range. {dateError}</p>}
      <Field id={`${id}-from`} label="From (UTC)" error={dateError || undefined}><Input ref={fromInput} id={`${id}-from`} type="date" min="1970-01-01" max="9999-12-31" value={from} onChange={event => setFrom(event.target.value)} aria-invalid={!!dateError} aria-describedby={fieldDescription(`${id}-from`, undefined, dateError)} /></Field>
      <Field id={`${id}-to`} label="To (UTC)"><Input ref={toInput} id={`${id}-to`} type="date" min="1970-01-01" max="9999-12-31" value={to} onChange={event => setTo(event.target.value)} aria-invalid={!!dateError} aria-describedby={dateError ? `${id}-from-error` : undefined} /></Field>
      <Button type="submit">Apply dates</Button>
    </form>
    <p className="analytics-range">Selected cohort: {view.range.from}–{view.range.to}, inclusive UTC days.</p>
    {view.loading && <p role="status">Loading this Link’s analytics…</p>}
    {view.error && <div className="analytics-panel analytics-error" role="alert"><h2>We couldn’t load this Link’s analytics</h2><p>{view.error}</p><Button onClick={() => void controller.current?.load()}>Retry analytics</Button><p>A dash means analytics are unavailable; it does not mean zero visits.</p></div>}
    <div className="analytics-metrics">{metrics.map((metric, index) => <article className={`analytics-metric analytics-metric-${index}`} key={metric.label}><h2>{metric.label}</h2>{view.loading ? <span className="analytics-skeleton analytics-value-skeleton" aria-hidden="true" /> : <strong>{metric.value}</strong>}<p>{metric.note}</p></article>)}</div>
    {data?.views === 0 && <div className="analytics-panel analytics-empty"><EmptyStateIllustration kind="analytics" /><div><h2>Waiting for the first reader</h2><p>This Link has no recorded views in the selected date range. Share an active Link to start measuring {props.contentKind === 'document' ? 'reading progress' : 'progress'}.</p><Button disabled={!openPath} onClick={openLink}>Open Link</Button></div></div>}
    <div className="analytics-details">
      <section className="analytics-panel"><h2>How far readers got</h2><p>Cumulative visits by furthest {itemLabel} reached.</p>
        {data ? rows!.length ? <ol className="analytics-steps">{rows!.map(step => <li key={step.id}><div><span>{step.position}. {step.title}</span><strong>{count(step.reached)}</strong></div><div className="analytics-bar" aria-hidden="true"><span style={{ width: `${data.views ? step.reached / data.views * 100 : 0}%` }} /></div></li>)}</ol> : <p>This Publication has no Steps. Views are measured, but there is no completion denominator.</p> : view.loading ? <div className="analytics-loading-rows" aria-hidden="true">{[0, 1, 2, 3].map(row => <div key={row}><span className="analytics-skeleton analytics-label-skeleton" /><span className="analytics-skeleton analytics-row-skeleton" /></div>)}</div> : <p>{itemLabel} progress is unavailable.</p>}
      </section>
      <section className="analytics-panel analytics-explanation"><h2>What this Link tracks</h2><p>A view records a successful visible public {contentLabel} reader or embed load. Started means a visit reached any {itemLabel}; completed means {props.contentKind === 'document' ? 'it reached the final Step' : 'it used a valid explicit Finish Guide'}.</p><p>{itemLabel} counts include every {itemLabel} up to a visit’s furthest reached {itemLabel}. Navigation can skip earlier {itemLabel}s, so these counts do not prove every earlier {itemLabel} was read.</p>{props.contentKind === 'demo' && <p>Reaching the last Screen or using Skip does not complete a Demo. A Finish Guide may complete it on an earlier Screen.</p>}<p>Completion is completed visits divided by started visits. A dash means there are no started visits to compare.</p><p>These counts are estimates of viewing activity, not a count of distinct people.</p><p>Anonymous visit keys last up to 30 minutes. These counts measure visits, not identified people. Authenticated previews are excluded.</p><p>Analytics do not store IP addresses, referrers, typed input or persistent visitor profiles.</p>{status && status !== 'Active' && <p>{status} Links retain their historical analytics and cannot be opened publicly.</p>}</section>
    </div>
    <section className="analytics-panel"><h2>Daily views</h2><p>Visits are grouped by the UTC day they opened. Progress remains attached to that visit’s opening date.</p>{data ? <div className="analytics-daily" tabIndex={0} role="region" aria-label="Daily views table"><table><caption>Views from {data.from} through {data.to} (UTC)</caption><thead><tr><th scope="col">UTC date</th><th scope="col">Views</th></tr></thead><tbody>{data.dailyViews.map(day => <tr key={day.date}><th scope="row">{day.date}</th><td>{count(day.views)}</td></tr>)}</tbody></table></div> : <p>{view.loading ? 'Loading daily views…' : 'Daily views are unavailable.'}</p>}</section>
  </section>;
}
