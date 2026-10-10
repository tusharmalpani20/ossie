import { useEffect, useId, useRef, useState } from 'react';
import { Search, X, Folder, FileText, Play } from 'lucide-react';
import { Button } from '@ossie/ui/components/button';
import { Input } from '@ossie/ui/components/input';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@ossie/ui/components/dialog';
import { VirtualList } from '@ossie/ui/components/virtual-list';
import { CollectionPagination } from '@ossie/ui/components/collection-pagination';
import { validateScopedSearchResult, type ScopedSearchResult } from '@ossie/shared';
import { api, ApiError } from './api';
import { navigate } from './navigation';
import './workspace-search.css';

type Props = { scope: 'organization' | 'project'; scopeId: string; name: string; disabled: boolean };
const labels = { project: 'Projects', document: 'Documents', demo: 'Demos' };
const icons = { project: Folder, document: FileText, demo: Play };
const itemKey = (item: ScopedSearchResult['items'][number]) => `${item.kind}:${item.id}`;

/** Scope is supplied by the verified shell, never selected or widened by this dialog. */
export function WorkspaceSearch({ scope, scopeId, name, disabled }: Props) {
  const [open, setOpen] = useState(false), [draft, setDraft] = useState('');
  const [page, setPage] = useState(1), [retry, setRetry] = useState(0), [composing, setComposing] = useState(false);
  const [response, setResponse] = useState<{ key: string; data?: ScopedSearchResult; error?: string } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null), input = useRef<HTMLInputElement>(null), immediate = useRef(false);
  const id = useId(), query = draft.trim(), key = JSON.stringify([scope, scopeId, query, page, retry]);
  const current = response?.key === key && !disabled && open ? response : null;
  const loading = !!query && open && !disabled && !current;
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (!event.isComposing && event.keyCode !== 229 && !disabled && (event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k') {
        event.preventDefault(); setResponse(null); setOpen(true);
      }
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [disabled]);
  useEffect(() => { if (disabled) { setOpen(false); setResponse(null); } }, [disabled]);
  useEffect(() => {
    if (!open || disabled || !query || composing) return;
    let active = true;
    const delay = immediate.current ? 0 : 250;
    immediate.current = false;
    const timer = window.setTimeout(() => {
      void api<unknown>(`/api/${scope === 'project' ? 'projects' : 'organizations'}/${encodeURIComponent(scopeId)}/search?${new URLSearchParams({ q: query, page: String(page) })}`)
        .then(value => {
          const data = validateScopedSearchResult(value, scope, scopeId, query);
          if (!data || data.scope !== scope || data.scopeId !== scopeId || data.query !== query)
            throw new Error('The search response could not be confirmed.');
          if (active) {
            if (data.page !== page) { setPage(data.page); return; }
            setResponse({ key, data });
          }
        }).catch(error => {
          if (active) setResponse({ key, error: error instanceof ApiError && [401, 403, 404].includes(error.status)
            ? 'Search is unavailable with your current access.' : error instanceof Error ? error.message : 'Search could not load.' });
        });
    }, delay);
    return () => { active = false; window.clearTimeout(timer); };
  }, [open, disabled, composing, query, page, retry, key, scope, scopeId]);
  useEffect(() => {
    if (!open || disabled || !query) return;
    const refresh = () => {
      if (document.visibilityState === 'visible') { immediate.current = true; setRetry(value => value + 1); }
    };
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); };
  }, [open, disabled, query]);
  const data = current?.data;
  function showItem(item: ScopedSearchResult['items'][number]) {
    const path = item.kind === 'project' ? `/projects/${item.projectId}`
      : `/projects/${item.projectId}?${new URLSearchParams({ view: item.kind === 'document' ? 'documents' : 'demos', contentId: item.id })}`;
    // Dirty editors decide whether navigation is accepted before this dialog closes.
    navigate(path, false, () => { setResponse(null); setOpen(false); });
  }
  return <>
    <Button ref={trigger} variant="neutral" className="workspace-search-trigger" disabled={disabled}
      aria-label={`Search this ${scope}`} aria-haspopup="dialog" aria-expanded={open} onClick={() => { setResponse(null); setOpen(true); }}>
      <Search aria-hidden="true" /><span>Search this {scope}…</span><kbd aria-hidden="true">⌘ / Ctrl K</kbd>
    </Button>
    <Dialog open={open} onOpenChange={value => { setResponse(null); setOpen(value); }}>
      <DialogContent className="workspace-search-dialog" initialFocus={input} finalFocus={trigger}>
        <DialogTitle>Search this {scope}</DialogTitle>
        <DialogDescription>{name} · {scope === 'project' ? 'Documents and Demos in this Project.' : 'Projects, Documents, and Demos you can access in this Organization.'}</DialogDescription>
        <form className="workspace-search-form" onKeyDown={event => {
          if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229)) event.preventDefault();
        }} onSubmit={event => { event.preventDefault(); if (!composing) { immediate.current = true; setRetry(value => value + 1); } }}>
          <label className="sr-only" htmlFor={id}>Search titles and content</label>
          <div className="workspace-search-field"><Search aria-hidden="true" />
            <Input ref={input} id={id} type="search" autoComplete="off" maxLength={200} value={draft} placeholder="Search titles and content…"
              onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)}
              onChange={event => { setResponse(null); setDraft(event.target.value); setPage(1); }} />
            {!!draft && <Button type="button" variant="ghost" size="icon-sm" aria-label="Clear search" onClick={() => { setResponse(null); setDraft(''); setPage(1); input.current?.focus(); }}><X aria-hidden="true" /></Button>}
          </div>
          <Button type="submit" disabled={!query || composing}>Search</Button>
        </form>
        <p className="workspace-search-status" role="status">{!query ? 'Search names, descriptions, and text inside Steps and Screens.' : loading ? 'Searching…' : current?.error ? 'Search could not load.' : data ? `${data.total.toLocaleString()} ${data.total === 1 ? "result" : "results"} for “${query}”` : ''}</p>
        {current?.error && <div className="ossie-alert" role="alert"><p>{current.error}</p><Button variant="neutral" onClick={() => { immediate.current = true; setRetry(value => value + 1); }}>Retry search</Button></div>}
        {data && !data.items.length && <p>No matches. Try another phrase or clear your search.</p>}
        {!!data?.items.length && <VirtualList items={data.items} getKey={itemKey} label="Search results" total={data.total} offset={(page - 1) * data.pageSize} resetKey={key}
          renderItem={(item, index) => { const Icon = icons[item.kind]; return <div>
            {(index === 0 || data.items[index - 1]?.kind !== item.kind) && <h2 className="workspace-search-group">{labels[item.kind]}</h2>}
            <Button type="button" variant="ghost" className="workspace-search-result" onClick={() => showItem(item)}>
              <Icon aria-hidden="true" /><span><strong>{item.title}</strong><small>{labels[item.kind].slice(0, -1)}{item.kind !== 'project' && ` · ${item.projectName}`} </small>{item.snippet && <span>{item.snippet}</span>}</span>
            </Button>
          </div>; }} />}
        {data && data.total > 25 && <CollectionPagination page={page} pageSize={data.pageSize} total={data.total} onPage={value => { immediate.current = true; setResponse(null); setPage(value); }} />}
      </DialogContent>
    </Dialog>
  </>;
}
