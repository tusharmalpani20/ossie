import { canManageProjectContent } from "@ossie/shared";
import { ClearFiltersButton } from "@ossie/ui/components/clear-filters-button";
import { useEffect, useId, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import type { ContentRecoveryPage, ContentRecoveryQuery } from '@ossie/shared';
import { Button } from '@ossie/ui/components/button';
import { Input } from '@ossie/ui/components/input';
import { IconButton } from '@ossie/ui/components/icon-button';
import { SearchActionIcon } from '@ossie/ui/components/ossie-action-icons';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@ossie/ui/components/select';
import { VirtualList } from '@ossie/ui/components/virtual-list';
import { CollectionPagination } from '@ossie/ui/components/collection-pagination';
import { EmptyStateIllustration } from '@ossie/ui/components/empty-state-illustration';
import type { Project } from './projects-api';
import { contentDenied, contentError } from './content-types';
import { ContentLifecycle } from './ContentLifecycle';
import { readContentRecovery } from './content-recovery-api';

type Props = {
  project: Project; actorId: string; query: ContentRecoveryQuery;
  onQuery(query: ContentRecoveryQuery): void; onActive(): void; onClearFilters?(): void;
  checkAuthority(): Promise<boolean>; onBusy(value: boolean): void;
};
const date = (value: string) => new Date(value).toLocaleString('en-GB', { timeZone: 'UTC', dateStyle: 'medium', timeStyle: 'short' }) + ' UTC';

/** Deleted rows expose management metadata only; they never open the ordinary Draft. */
export function ContentRecovery(props: Props) {
  const { project, actorId, query } = props;
  const canManage = canManageProjectContent(project.role);
  const latest = useRef(props); latest.current = props;
  const allowed = useRef(canManage); allowed.current = canManage;
  const live = useRef(false), sequence = useRef(0), request = useRef<AbortController | null>(null);
  const locked = useRef(false), trigger = useRef<HTMLButtonElement | null>(null), heading = useRef<HTMLHeadingElement>(null);
  const focusPage = useRef<string | null>(null);
  const [result, setResult] = useState<ContentRecoveryPage | null>(null), [error, setError] = useState('');
  const [loading, setLoading] = useState(true), [denied, setDenied] = useState(false), [retry, setRetry] = useState(0);
  const [draft, setDraft] = useState(query.q), [target, setTarget] = useState<string | null>(null);
  const composing = useRef(false), [isComposing, setComposing] = useState(false);
  const [busy, setBusy] = useState(false), [online, setOnline] = useState(navigator.onLine);
  const searchId = useId(), statusId = useId(), sortId = useId(), queryKey = JSON.stringify(query);
  const paginationKey = JSON.stringify([actorId, project.organizationId, project.id, query]);
  const lastPagination = useRef<{ key: string; total: number; page: number; pageSize: number } | null>(null);
  const plural = query.kind === 'document' ? 'Documents' : 'Demos', singular = query.kind === 'document' ? 'Document' : 'Demo';
  useEffect(() => {
    live.current = true;
    return () => { live.current = false; sequence.current++; request.current?.abort(); latest.current.onBusy(false); };
  }, []);
  useEffect(() => { setDraft(query.q); }, [query.q]);
  useEffect(() => {
    if (draft === query.q || busy || target || isComposing) return;
    const timer = setTimeout(() => {
      // compositionstart can precede the effect cleanup for an already scheduled search.
      if (!composing.current) latest.current.onQuery({ ...latest.current.query, q: draft, page: 1 });
    }, 300);
    return () => clearTimeout(timer);
  }, [draft, query.q, busy, target, isComposing]);
  useEffect(() => {
    const changed = () => setOnline(navigator.onLine);
    window.addEventListener('online', changed); window.addEventListener('offline', changed);
    return () => { window.removeEventListener('online', changed); window.removeEventListener('offline', changed); };
  }, []);
  useEffect(() => {
    const current = ++sequence.current;
    request.current?.abort();
    if (!canManage || denied) { setResult(null); setLoading(false); return; }
    if (!online || target) { setLoading(false); return; }
    const controller = new AbortController(); request.current = controller;
    setLoading(true); setError(''); setResult(null);
    const valid = () => live.current && current === sequence.current && allowed.current && !controller.signal.aborted;
    void (async () => {
      try {
        if (!await latest.current.checkAuthority() || !valid()) return;
        const value = await readContentRecovery({ organizationId: project.organizationId, projectId: project.id }, query, controller.signal);
        if (valid()) {
          setResult(value);
          if (focusPage.current === queryKey) {
            focusPage.current = null;
            requestAnimationFrame(() => {
              if (!valid()) return;
              heading.current?.scrollIntoView({ block: 'start' });
              heading.current?.focus({ preventScroll: true });
            });
          }
        }
      } catch (failure) {
        if (!valid()) return;
        if (contentDenied(failure)) { setDenied(true); setResult(null); void latest.current.checkAuthority().catch(() => {}); }
        else setError(contentError(failure));
      } finally { if (valid()) setLoading(false); }
    })();
    return () => controller.abort();
  }, [project.id, project.organizationId, queryKey, canManage, denied, online, target, retry]);
  useEffect(() => {
    const fresh = () => {
      if (document.visibilityState !== 'visible') return;
      void latest.current.checkAuthority().catch(() => {});
      if (!locked.current && !target) setRetry(value => value + 1);
    };
    const timer = setInterval(fresh, 30000);
    window.addEventListener('focus', fresh); document.addEventListener('visibilitychange', fresh);
    return () => { clearInterval(timer); window.removeEventListener('focus', fresh); document.removeEventListener('visibilitychange', fresh); };
  }, [target]);
  const visible = canManage && !denied && result && JSON.stringify(result.query) === queryKey ? result : null;
  // A same-query refresh withholds recovery rows but keeps an open size chooser mounted.
  // Scope changes, failures and lost authority must also clear the remembered range.
  if (lastPagination.current?.key !== paginationKey || !canManage || denied || error) lastPagination.current = null;
  if (visible) lastPagination.current = { key: paginationKey, total: visible.total, page: visible.page, pageSize: query.pageSize };
  const pagination = visible ? lastPagination.current : loading ? lastPagination.current : null;
  const disabled = busy || loading || !online || !!error || !!target;
  const paginationDisabled = busy || !online || !!error || !!target || !canManage || denied || isComposing || draft !== query.q;
  const finalFocus = () => trigger.current?.isConnected && !trigger.current.disabled ? trigger.current : heading.current;
  function close() {
    setTarget(null); setRetry(value => value + 1);
    requestAnimationFrame(() => { if (live.current) finalFocus()?.focus({ preventScroll: true }); });
  }
  function change(next: Partial<ContentRecoveryQuery>) {
    if (!disabled) props.onQuery({ ...query, ...next });
  }
  function pageChange(next: Partial<ContentRecoveryQuery>) {
    if (paginationDisabled) return;
    const value = { ...query, ...next };
    if (JSON.stringify(value) === queryKey) return;
    focusPage.current = JSON.stringify(value);
    props.onQuery(value);
  }
  return <section className="content-library content-recovery">
    <div className="collection-heading"><div>
      <h1 className="workspace-page-title" tabIndex={-1} ref={heading}>{plural}</h1>
    </div></div>
    {!canManage || denied ? <div className="collection-state" role="status">
      <EmptyStateIllustration kind="permission" /><h2>Content recovery is unavailable</h2>
      <p>A Project Owner, Project Admin or Organization Admin can manage deleted Content.</p>
      <Button variant="neutral" disabled={busy} onClick={props.onActive}>Back to active</Button>
    </div> : <>
      {!online && <p role="status">You’re offline. Reconnect to review current recovery deadlines.</p>}
      <div className="workspace-card content-collection"><form className="content-filters collection-toolbar" onSubmit={event => {
        event.preventDefault();
        if (!disabled && canManage && !denied && !isComposing && !composing.current) props.onQuery({ ...query, q: draft, page: 1 });
      }}>
        <div><label htmlFor={searchId}>Search deleted {plural.toLowerCase()}</label><div className="content-search">
          <Search aria-hidden="true" /><Input id={searchId} type="search" value={draft} maxLength={2000}
          disabled={busy || !!target} placeholder="Search by title" onChange={event => setDraft(event.target.value)}
          onCompositionStart={() => { composing.current = true; setComposing(true); }}
          onCompositionEnd={event => { composing.current = false; setDraft(event.currentTarget.value); setComposing(false); }}
          onKeyDown={event => {
            if (event.key === 'Enter' && (event.nativeEvent.isComposing || composing.current)) event.preventDefault();
          }} /></div></div>
        <div><label htmlFor={statusId}>Status</label><Select value="deleted" disabled={busy}
          onValueChange={value => { if (value === 'active' && !busy) props.onActive(); }}>
          <SelectTrigger id={statusId}><SelectValue>Deleted</SelectValue></SelectTrigger>
          <SelectContent><SelectItem value="active">Active</SelectItem><SelectItem value="deleted">Deleted</SelectItem></SelectContent>
        </Select></div>
        <div><label htmlFor={sortId}>Sort</label><Select value={query.sort} disabled={disabled}
          onValueChange={value => { if (value === 'newest' || value === 'name') change({ sort: value, page: 1 }); }}>
          <SelectTrigger id={sortId}><SelectValue>{query.sort === 'newest' ? 'Recently deleted' : 'Name'}</SelectValue></SelectTrigger>
          <SelectContent><SelectItem value="newest">Recently deleted</SelectItem><SelectItem value="name">Name</SelectItem></SelectContent>
        </Select></div>
        <div className="collection-search-actions">
          <IconButton type="submit" label="Search" variant="neutral" disabled={disabled || isComposing}><SearchActionIcon /></IconButton>
          {/* Deleted differs from the default Active filter, so reset is always available here. */}
          <ClearFiltersButton disabled={disabled || isComposing} onClick={() => {
            if (!disabled && !isComposing && !composing.current) (props.onClearFilters ?? props.onActive)();
          }} />
        </div>
      </form>
      {loading && <p role="status">Loading deleted {plural}…</p>}
      {error && <div role="alert" className="form-error">{error} <Button variant="neutral" disabled={busy || !online} onClick={() => setRetry(value => value + 1)}>Retry</Button></div>}
      {visible?.items.length ? <VirtualList items={visible.items} getKey={item => item.content.id} label={`Deleted ${plural}`}
        total={visible.total} offset={(visible.page - 1) * query.pageSize} resetKey={queryKey}
        renderItem={item => <article className="content-recovery-row">
          <h2>{item.content.title}</h2><p className="content-meta">Deleted {date(item.content.deletedAt!)}</p>
          <p><strong>Recovery deadline: {date(item.content.recoveryDeadline!)}</strong></p>
          <p className="content-lifecycle-policy">Deletion pauses otherwise-active Links and embeds. Previously active, unexpired Links can resume after Restore.</p>
          <p className="content-meta">The saved Draft, History and Publications remain retained for recovery. Protected Media Assets remain intact.</p>
          {!item.canRestore && <p role="status">The recovery window has ended. Restore is unavailable.</p>}
          <Button disabled={disabled || !item.canRestore}
            onClick={event => { trigger.current = event.currentTarget; sequence.current++; request.current?.abort(); setTarget(item.content.id); }}>
            Restore {singular}</Button>
        </article>} /> : visible && !loading && !error ? <div className="collection-state content-empty">
          <EmptyStateIllustration kind={visible.totalAll ? 'history' : query.kind === 'document' ? 'documents' : 'demos'} />
          <div>
          <h2>{visible.totalAll ? `No matching deleted ${plural.toLowerCase()}` : `No deleted ${plural.toLowerCase()} yet`}</h2>
          <p>{visible.totalAll ? `No titles match this search. There ${visible.totalAll === 1 ? 'is' : 'are'} ${visible.totalAll} deleted ${visible.totalAll === 1 ? singular : plural} in this recovery view; each recovery deadline still applies.` : `Deleted ${plural.toLowerCase()} will appear here.`}</p>
          {!visible.totalAll && <Button onClick={props.onActive}>Back to active</Button>}
          </div>
        </div> : null}
      {pagination && <CollectionPagination total={pagination.total} page={pagination.page} pageSize={pagination.pageSize} disabled={paginationDisabled}
        onPage={page => pageChange({ page })} onPageSize={pageSize => pageChange({ page: 1, pageSize: pageSize as 25 | 50 | 100 })} />}
      {pagination && !visible && loading && <p role="status">Refreshing deleted {plural}; pagination shows the last confirmed range for these filters.</p>}
      </div>
    </>}
    {target && <ContentLifecycle key={target} scope={{ organizationId: project.organizationId, projectId: project.id, contentId: target, kind: query.kind }}
      actorId={actorId} action="restore" canManage={canManage && !denied} checkAuthority={props.checkAuthority} finalFocus={finalFocus}
      onBusy={value => { locked.current = value; setBusy(value); latest.current.onBusy(value); }} onClose={close}
      onUnavailable={() => { lastPagination.current = null; setResult(null); void latest.current.checkAuthority().catch(() => {}); setRetry(value => value + 1); }}
      onConfirmed={() => { lastPagination.current = null; setResult(null); setRetry(value => value + 1); }} />}
  </section>;
}
