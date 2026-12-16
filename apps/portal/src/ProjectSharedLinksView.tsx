import { ClearFiltersButton } from "@ossie/ui/components/clear-filters-button";
import { useEffect, useId, useRef, useState } from 'react';
import { Search, RefreshCw, Plus, FileText, Play, Copy, ExternalLink, Settings2, ChartNoAxesColumn } from 'lucide-react';
import { IconButton } from '@ossie/ui/components/icon-button';
import { publicLinkPath, type ProjectSharedLinksQuery, type ProjectSharedLinkItem } from '@ossie/shared';
import { Button } from '@ossie/ui/components/button';
import { Field } from '@ossie/ui/components/field';
import { Input } from '@ossie/ui/components/input';
import { Textarea } from '@ossie/ui/components/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ossie/ui/components/select';
import { VirtualList } from '@ossie/ui/components/virtual-list';
import { CollectionPagination } from '@ossie/ui/components/collection-pagination';
import { EmptyStateIllustration } from '@ossie/ui/components/empty-state-illustration';
import type { ProjectSharedLinksView as CollectionView } from './project-shared-links-controller';
import { LinkStatusBadge } from './LinkStatusBadge';
import './ProjectSharedLinksView.css';

export type ProjectSharedLinksViewProps = {
 projectName: string; projectId: string; view: CollectionView; online: boolean; busy: boolean;
 onQuery(query: ProjectSharedLinksQuery): void; onRefresh(): void; onBack(): void;
 onContents(kind: 'document' | 'demo'): void; onCreate(): void;
 onDetails(item: ProjectSharedLinkItem, invoker: HTMLElement): void;
 onAnalytics(item: ProjectSharedLinkItem): void;
};
const queryKey = (q: ProjectSharedLinksQuery) => JSON.stringify([q.q,q.kind,q.status,q.sort,q.page,q.pageSize]);
const rowKey = (row: ProjectSharedLinkItem) => `${row.link.kind}:${row.link.id}`;
const number = (value: number) => value.toLocaleString();
const utc = (value: string) => `${new Intl.DateTimeFormat('en-GB', { dateStyle:'medium', timeStyle:'short', timeZone:'UTC' }).format(new Date(value))} UTC`;
const statuses = [{value:'all',label:'All statuses'},{value:'active',label:'Active'},{value:'expired',label:'Expired'},{value:'revoked',label:'Revoked'}] as const;
const kinds = [{value:'all',label:'Documents & Demos'},{value:'document',label:'Documents'},{value:'demo',label:'Demos'}] as const;

export function ProjectSharedLinksView(props: ProjectSharedLinksViewProps) {
 const { view, projectId, online, busy } = props;
 const query = view.query, key = `${projectId}/${queryKey(query)}`;
 // A host scope/query switch masks old metadata before any effects run.
 const data = view.verified && !view.loading && !view.error && !view.denied && view.data?.projectId === projectId
  && queryKey(view.data) === queryKey(query) ? view.data : null;
 // Keep only pagination metadata during a same-query refresh so an open size
 // chooser remains mounted. Rows and authority always require fresh verification.
 const lastPagination = useRef<{key:string;total:number;page:number;pageSize:number} | null>(null);
 if(lastPagination.current?.key !== key || view.denied || view.error)lastPagination.current=null;
 if(data)lastPagination.current={key,total:data.total,page:query.page,pageSize:query.pageSize};
 const pagination=data ? lastPagination.current : view.loading ? lastPagination.current : null;
 const paginationBeyond=!!pagination && pagination.page>Math.max(1,Math.ceil(pagination.total/pagination.pageSize));
 const identity = data ? `${key}/${data.asOf}` : '';
 const mounted = useRef(false), copySequence = useRef(0), searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
 const id = useId(), resultsHeading = useRef<HTMLHeadingElement>(null), focusPage = useRef<string | null>(null);
 const [search, setSearch] = useState({projectId,confirmed:query.q,value:query.q});
 const searchValue = search.projectId === projectId && search.confirmed === query.q ? search.value : query.q;
 const searchPending = searchValue !== query.q;
 const latest = useRef({props,data,identity,key,searchPending}); latest.current = {props,data,identity,key,searchPending};
 const [copy, setCopy] = useState<{identity:string;row:string;url:string;message:string} | null>(null);
 const locked = busy || !online || view.denied;
 const actionLocked = locked || searchPending;
 useEffect(() => { mounted.current = true; return () => { mounted.current = false; copySequence.current++; if(searchTimer.current)clearTimeout(searchTimer.current); }; }, []);
 useEffect(() => {
  if(searchTimer.current)clearTimeout(searchTimer.current);
  setSearch({projectId,confirmed:query.q,value:query.q}); copySequence.current++;
 }, [projectId,query.q]);
 useEffect(() => { copySequence.current++; }, [identity,busy,online,searchPending]);
 useEffect(() => {
  if (!data || busy || !online || searchPending) return;
  const last = Math.max(1,Math.ceil(data.total/query.pageSize));
  // Server totals can shrink between navigation and the next confirmed read.
  if(query.page > last){focusPage.current=`${projectId}/${queryKey({...query,page:last})}`;props.onQuery({...query,page:last});return;}
  if(focusPage.current === key){focusPage.current=null;resultsHeading.current?.scrollIntoView({block:'start'});resultsHeading.current?.focus({preventScroll:true});}
 }, [data,key,busy,online,searchPending]);
 function issue(next: ProjectSharedLinksQuery, pageFocus=false) {
  const current=latest.current;
  if(current.props.busy || !current.props.online || current.props.view.denied || pageFocus && current.searchPending)return;
  if(searchTimer.current)clearTimeout(searchTimer.current);
  if(pageFocus)focusPage.current=`${current.props.projectId}/${queryKey(next)}`;
  current.props.onQuery(next);
 }
 function searchChanged(value: string) {
  latest.current.searchPending = value !== latest.current.props.view.query.q;
  setSearch({projectId,confirmed:query.q,value});
  if(searchTimer.current)clearTimeout(searchTimer.current);
  const scope=key;
  searchTimer.current=setTimeout(()=>{if(mounted.current && latest.current.key===scope)issue({...latest.current.props.view.query,q:value,page:1});},350);
 }
 function allowed(row: ProjectSharedLinkItem, captured=identity) {
  const current=latest.current;
  return mounted.current && !!captured && current.identity===captured && !current.props.busy && current.props.online && !current.searchPending
   && !!current.data?.items.some(item=>rowKey(item)===rowKey(row));
 }
 async function copyLink(row: ProjectSharedLinkItem) {
  if(!data || !allowed(row))return;
  const captured=identity, sequence=++copySequence.current;
  const url=data.publicBaseUrl.replace(/\/$/,'')+publicLinkPath(row.link.path);
  let message='Link copied.';
  try { await navigator.clipboard.writeText(url); }
  catch { message='Copy was not allowed. Select the full URL below and copy it manually.'; }
  // A clipboard completion must not restore private feedback after a scope/read change.
  if(sequence===copySequence.current && allowed(row,captured))setCopy({identity:captured,row:rowKey(row),url,message});
 }
 if(view.denied)return <section className="project-shared-links"><h1>Shared links unavailable</h1>
  <div className="shared-links-panel shared-links-state"><EmptyStateIllustration kind="permission" /><div><h2>These Links aren’t available to this account</h2>
   <p>Choose a Project you can access.</p><Button disabled={busy} onClick={props.onBack}>Back</Button></div></div></section>;
 const filtersActive=!!query.q || query.kind!=='all' || query.status!=='all';
 const canReset=!!searchValue || filtersActive || query.sort!=='newest';
 const emptyProject=!!data && data.counts.total===0;
 const beyond=!!data && query.page>Math.max(1,Math.ceil(data.total/query.pageSize));
 return <section className="project-shared-links" aria-busy={view.loading}>
  <header className="shared-links-heading"><div>
   <h1 className="workspace-page-title" id="project-shared-links-heading" tabIndex={-1}>Shared links</h1></div>
   <div className="shared-links-heading-actions"><IconButton label="Refresh Links" variant="neutral" disabled={locked || view.loading} onClick={props.onRefresh}><RefreshCw aria-hidden="true" /></IconButton>
    <IconButton label="Create Link" disabled={actionLocked || !data?.canManage} onClick={props.onCreate}><Plus aria-hidden="true" /></IconButton></div></header>
  <ul className="shared-links-counts" aria-label="Whole Project Link counts">
   {(['total','active','expired','revoked'] as const).map(label=><li key={label}><strong>{data ? number(data.counts[label]) : '—'}</strong> {label==='total'?'Links':label}</li>)}
  </ul>
  {!online && <p className="shared-links-notice" role="status">You’re offline. Reconnect, then refresh to confirm current Links. Search and actions are paused.</p>}
  {busy && <p className="shared-links-notice" role="status">Finish or check the current Link operation before changing this collection.</p>}
  {data && !data.canManage && <p className="shared-links-muted">Read-only access. An Organization Admin, Project Admin or Project Owner manages Links.</p>}
  <div className="shared-links-panel">
   <form className="shared-links-filters collection-toolbar" onSubmit={event=>{event.preventDefault();issue({...query,q:searchValue,page:1});}}>
    <Field id={`${id}-search`} label="Search shared links"><div className="shared-links-search"><Search aria-hidden="true" />
     <Input id={`${id}-search`} type="search" value={searchValue} maxLength={2000} placeholder="Link name or current content title" disabled={locked}
      onChange={event=>searchChanged(event.target.value)} />
    </div></Field>
    <Field id={`${id}-status`} label="Link status"><Select disabled={locked} value={query.status} onValueChange={value=>{if(statuses.some(s=>s.value===value))issue({...query,q:searchValue,status:value as ProjectSharedLinksQuery['status'],page:1});}}>
     <SelectTrigger id={`${id}-status`}><SelectValue>{statuses.find(s=>s.value===query.status)?.label}</SelectValue></SelectTrigger>
     <SelectContent>{statuses.map(s=><SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}</SelectContent></Select></Field>
    <Field id={`${id}-kind`} label="Content type"><Select disabled={locked} value={query.kind} onValueChange={value=>{if(kinds.some(k=>k.value===value))issue({...query,q:searchValue,kind:value as ProjectSharedLinksQuery['kind'],page:1});}}>
     <SelectTrigger id={`${id}-kind`}><SelectValue>{kinds.find(k=>k.value===query.kind)?.label}</SelectValue></SelectTrigger>
     <SelectContent>{kinds.map(k=><SelectItem key={k.value} value={k.value}>{k.label}</SelectItem>)}</SelectContent></Select></Field>
    <Field id={`${id}-sort`} label="Sort"><Select disabled={locked} value={query.sort} onValueChange={value=>{if(value==='newest'||value==='oldest')issue({...query,q:searchValue,sort:value,page:1});}}>
     <SelectTrigger id={`${id}-sort`}><SelectValue>{query.sort==='newest'?'Newest first':'Oldest first'}</SelectValue></SelectTrigger>
     <SelectContent><SelectItem value="newest">Newest first</SelectItem><SelectItem value="oldest">Oldest first</SelectItem></SelectContent></Select></Field>
    <div className="shared-links-search-actions"><IconButton label="Search" type="submit" variant="neutral" disabled={locked}><Search aria-hidden="true" /></IconButton>
     {canReset && <ClearFiltersButton variant="neutral" disabled={locked} onClick={()=>{setSearch({projectId,confirmed:query.q,value:''});issue({...query,q:'',kind:'all',status:'all',sort:'newest',page:1});}} />}</div>
   </form>
   {searchPending && <p className="shared-links-notice" role="status">Edited search has not been applied yet. Row and page actions are paused until the matching results are confirmed.</p>}
   {!emptyProject && <><h2 className="shared-links-results-heading sr-only" ref={resultsHeading} tabIndex={-1}>Shared Link results</h2>
   <p className="shared-links-result-summary sr-only" role="status">{data ? `${number(data.total)} matching ${data.total===1?'Link':'Links'}` : view.loading ? 'Loading Links and counts…' : 'Links and counts are unavailable.'}
    {query.q && ` · Search: “${query.q}”`} · {kinds.find(k=>k.value===query.kind)?.label} · {statuses.find(s=>s.value===query.status)?.label}</p></>}
   {view.error ? <div className="shared-links-state shared-links-failed" role="alert"><EmptyStateIllustration kind="offline" /><div>
    <h2>We couldn’t get the latest Links</h2><p>{view.error}</p><p>Unavailable counts do not mean zero. Your Links and Publications were not changed by this failed read.</p>
    <div className="shared-links-state-actions"><Button disabled={locked} onClick={props.onRefresh}>Retry loading</Button><Button variant="neutral" disabled={busy} onClick={props.onBack}>Project overview</Button></div>
   </div></div> : !data ? <div className="shared-links-loading" role="status"><span>Loading shared Links…</span><div aria-hidden="true">{[1,2,3].map(n=><div key={n} className="shared-links-skeleton"><span/><span/><span/></div>)}</div></div>
   : emptyProject ? <div className="shared-links-state shared-links-empty"><EmptyStateIllustration kind="shared-links" /><div><h2 ref={resultsHeading} tabIndex={-1}>No shared links yet</h2>
    <p>Publish a Document or Demo, then create a link.</p><div className="shared-links-state-actions">
     <Button variant="neutral" disabled={busy} onClick={()=>props.onContents('document')}><FileText aria-hidden="true" />Browse Documents</Button><Button variant="neutral" disabled={busy} onClick={()=>props.onContents('demo')}><Play aria-hidden="true" />Browse Demos</Button></div></div></div>
   : data.total===0 ? <div className="shared-links-state"><EmptyStateIllustration kind="links" /><div><h2>{query.q?`No Links match “${query.q}”`:'No Links match these filters'}</h2>
    <p>{number(data.counts.total)} Links exist in this Project. Try another name, content title or filter.</p><div className="shared-links-state-actions">
     {query.q && <ClearFiltersButton disabled={locked} onClick={()=>issue({...query,q:'',page:1})} label="Clear search" />}
     <Button variant="neutral" disabled={locked} onClick={()=>issue({...query,q:'',kind:'all',status:'all',page:1})}>Browse all Links</Button></div></div></div>
   : beyond ? <div className="shared-links-state"><div><h2>This page is no longer available</h2><p>{number(data.total)} Links match. Returning to the last available page when online.</p>
    <Button disabled={locked} onClick={()=>issue({...query,page:Math.max(1,Math.ceil(data.total/query.pageSize))},true)}>Go to last page</Button></div></div>
   : <><div className="shared-links-row-labels" aria-hidden="true"><span>Link</span><span>Published content</span><span>Status</span><span>Views</span><span>Actions</span></div>
   <VirtualList rowGap={0} items={data.items} getKey={rowKey} label="Shared Links" total={data.total} offset={(query.page-1)*query.pageSize} resetKey={key}
    renderItem={item=>{
     const {link}=item, status=link.revokedAt?'Revoked':link.expiresAt&&Date.parse(link.expiresAt)<=Date.parse(data.asOf)?'Expired':'Active';
     const url=data.publicBaseUrl.replace(/\/$/,'')+publicLinkPath(link.path);
     const feedback=!searchPending && copy?.identity===identity && copy.row===rowKey(item)?copy:null;
     return <article className="shared-links-row" aria-label={`${link.name}, ${link.kind==='document'?'Document':'Demo'}, ${status}`}>
      <details className="shared-links-row-identity"><summary title={`Details: ${link.name}`}><h3>{link.name}</h3></summary>
       <div className="shared-links-row-metadata"><p className="shared-links-slug">/{link.slug}</p><p>Created {utc(link.createdAt)} · {link.createdBy.name}</p><p>Publication: {utc(item.publishedAt)}</p></div></details>
      <div className="shared-links-row-publication" title={`${link.kind==='document'?'Document':'Demo'}: ${item.contentTitle}`}>
       {link.kind==='document'?<FileText aria-hidden="true" />:<Play aria-hidden="true" />}<span>{item.contentTitle}</span></div>
      <div className="shared-links-row-status"><LinkStatusBadge status={status} />{link.expiresAt && <p title={utc(link.expiresAt)}>{status==='Expired'?'Expired':'Expires'} {new Date(link.expiresAt).toLocaleDateString('en-GB',{timeZone:'UTC'})}</p>}</div>
      <span className="shared-links-row-views" title="All-time views · Estimate">{number(item.views)}<span className="shared-links-row-views-label" aria-hidden="true"> views</span><span className="sr-only"> all-time {item.views===1?'view':'views'} · Estimate</span></span>
      <div className="shared-links-row-actions"><IconButton density="compact" label={`Copy link: ${link.name}`} variant="neutral" disabled={actionLocked} onClick={()=>void copyLink(item)}><Copy aria-hidden="true" /></IconButton>
       <IconButton density="compact" label={`Analytics: ${link.name}`} variant="neutral" disabled={actionLocked} onClick={()=>{if(allowed(item))props.onAnalytics(item);}}><ChartNoAxesColumn aria-hidden="true" /></IconButton>
       <IconButton density="compact" label={`${data.canManage?'Manage link':'Details'}: ${link.name}`} variant="neutral" disabled={actionLocked} onClick={event=>{if(allowed(item))props.onDetails(item,event.currentTarget);}}><Settings2 aria-hidden="true" /></IconButton>
       <IconButton density="compact" label={`Open link: ${link.name}`} variant="neutral" disabled={actionLocked} nativeButton={false} render={<a href={actionLocked?undefined:url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" />}
        onClick={event=>{if(!allowed(item))event.preventDefault();}}><ExternalLink aria-hidden="true" /></IconButton></div>
      {feedback && <div className="shared-links-copy"><p role="status">{feedback.message}</p><Field id={`${id}-${link.kind}-${link.id}-url`} label="Full public URL">
       <Textarea id={`${id}-${link.kind}-${link.id}-url`} readOnly value={feedback.url} onFocus={event=>event.currentTarget.select()} /></Field></div>}
     </article>;
    }} />
    <details className="shared-links-about shared-links-muted"><summary>About shared links</summary><p>Views estimate public loads, not unique people. Anyone with the address can open an active Link. Times are UTC; status checked {utc(data.asOf)}. Expand a Link name for its address and Publication.</p></details>
   </>}
   {pagination && !paginationBeyond && <CollectionPagination total={pagination.total} page={pagination.page} pageSize={pagination.pageSize} disabled={actionLocked}
     onPage={page=>issue({...query,page},true)} onPageSize={pageSize=>{if(pageSize===25||pageSize===50||pageSize===100)issue({...query,pageSize,page:1},true);}} />}
   {pagination && !data && view.loading && <p className="shared-links-muted" role="status">Refreshing Links; pagination shows last confirmed range for these filters.</p>}
   {filtersActive && data && <p className="shared-links-muted sr-only">Filters affect matching results; the counts above describe the whole available Project collection.</p>}
  </div>
 </section>;
}
