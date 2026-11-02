import { ClearFiltersButton } from "@ossie/ui/components/clear-filters-button";
import { publicationTimestamp } from './publication-timestamp';
import { useEffect, useId, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { validateProjectLinkTargetsQuery, type ProjectLinkTarget, type ProjectLinkTargetsQuery } from '@ossie/shared';
import { Button } from '@ossie/ui/components/button';
import { Field, fieldDescription } from '@ossie/ui/components/field';
import { Input } from '@ossie/ui/components/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ossie/ui/components/select';
import { VirtualList } from '@ossie/ui/components/virtual-list';
import { CollectionPagination } from '@ossie/ui/components/collection-pagination';
import type { LinkTargetsView } from './link-targets-controller';

export type ProjectLinkTargetPickerProps = {
  projectId: string;
  view: LinkTargetsView;
  selected: ProjectLinkTarget | null;
  disabled: boolean;
  onQuery(query: ProjectLinkTargetsQuery): void;
  onSelect(target: ProjectLinkTarget): void;
};
const kindLabel = (kind: ProjectLinkTargetsQuery['kind']) => kind === 'all' ? 'All content' : kind === 'document' ? 'Documents' : 'Demos';

const targetKey = (target: ProjectLinkTarget) => target.publication.id;

/** Discovery pages never replace the separately reviewed selected Publication. */
export function ProjectLinkTargetPicker(props: ProjectLinkTargetPickerProps) {
  const id = useId(), latest = useRef(props); latest.current = props;
  const [draft, setDraft] = useState(props.view.query.q), [error, setError] = useState(''), [open, setOpen] = useState(false);
  const search = useRef<HTMLInputElement>(null), results = useRef<HTMLHeadingElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null), focusPage = useRef(false);
  const clearTimer = () => { if (timer.current !== null) { clearTimeout(timer.current); timer.current = null; } };
  const locked = props.disabled || props.view.denied;
  useEffect(() => { setDraft(props.view.query.q); setError(''); setOpen(false); focusPage.current = false; }, [props.projectId, props.view.query.q]);
  function submit(query: ProjectLinkTargetsQuery) {
    clearTimer();
    if (latest.current.disabled || latest.current.view.denied) return;
    const next = validateProjectLinkTargetsQuery(query);
    if (!next) { setError('Use at most 2,000 characters in the search.'); search.current?.focus(); return; }
    setError(''); latest.current.onQuery(next);
  }
  useEffect(() => {
    clearTimer();
    if (locked || draft === props.view.query.q) return;
    timer.current = setTimeout(() => submit({ ...latest.current.view.query, q: draft, page: 1 }), 350);
    return clearTimer;
  }, [draft, props.view.query.q, props.view.query.kind, locked, props.projectId]);
  useEffect(() => () => clearTimer(), []);
  useEffect(() => { if (locked) setOpen(false); }, [locked]);
  const { view } = props;
  const data = view.verified && !view.loading && !view.denied && view.data?.projectId === props.projectId &&
    view.data.kind === view.query.kind && view.data.q === view.query.q && view.data.page === view.query.page ? view.data : null;
  const selected = props.selected?.content.projectId === props.projectId ? props.selected : null;
  useEffect(() => {
    if (focusPage.current && data) { focusPage.current = false; results.current?.focus(); }
  }, [data]);
  const pageTo = (page: number) => { focusPage.current = true; submit({ ...view.query, page }); };
  if (view.denied) return <section aria-label="Published content targets"><p role="alert" className="content-note">Published targets are unavailable with your current Project access.</p></section>;
  return <section className="flex min-w-0 flex-col gap-3" aria-label="Published content targets">
    <h3>Published content</h3>
    {selected ? <div className="document-share-publication">
      <strong>Selected: {selected.content.title}</strong>
      <p>{selected.content.kind === 'document' ? 'Document' : 'Demo'} · Published {publicationTimestamp(selected.publication.publishedAt)}</p>
      <p>The title is the current Content name. This selected Publication stays selected across searches and pages.</p>
    </div> : <p>Choose a published Document or Demo in this Project.</p>}
    <div className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <Field id={`${id}-search`} label="Search published content" error={error}>
        <div className="relative"><Search aria-hidden="true" className="pointer-events-none absolute left-3 top-3 size-5 text-[var(--muted-ink)]" />
        <Input id={`${id}-search`} ref={search} type="search" className="pl-10" value={draft} maxLength={2000} disabled={locked}
          aria-invalid={!!error} aria-describedby={fieldDescription(`${id}-search`, undefined, error)}
          onChange={event => { setDraft(event.target.value); setError(''); }}
          onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); submit({ ...view.query, q: draft, page: 1 }); } }} /></div>
      </Field>
      <Field id={`${id}-kind`} label="Content type">
        <Select value={view.query.kind} open={open && !locked} onOpenChange={setOpen} disabled={locked}
          onValueChange={value => { if (value === 'all' || value === 'document' || value === 'demo') submit({ kind: value, q: draft, page: 1 }); }}>
          <SelectTrigger id={`${id}-kind`}><SelectValue>{kindLabel(view.query.kind)}</SelectValue></SelectTrigger>
          <SelectContent><SelectItem value="all">All content</SelectItem><SelectItem value="document">Documents</SelectItem><SelectItem value="demo">Demos</SelectItem></SelectContent>
        </Select>
      </Field>
    </div>
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="neutral" disabled={locked} onClick={() => submit({ ...view.query, q: draft, page: 1 })}>Search</Button>
      {(draft || view.query.q) && <ClearFiltersButton type="button" variant="neutral" disabled={locked} onClick={() => { setDraft(''); submit({ ...view.query, q: '', page: 1 }); search.current?.focus(); }} label="Clear search" />}
    </div>
    {draft !== view.query.q && <p className="content-note">The edited search has not been applied yet.</p>}
    {view.loading && <p role="status" aria-busy="true">Loading published targets…</p>}
    {view.error && <div className="form-error" role="alert"><p>{view.error}</p><Button type="button" variant="neutral" disabled={locked || view.loading} onClick={() => submit(view.query)}>Retry loading targets</Button></div>}
    {data && <>
      <h4 ref={results} tabIndex={-1} aria-live="polite">Published targets · {data.total} {data.total === 1 ? 'result' : 'results'}</h4>
      <p>{kindLabel(data.kind)}{data.q ? ` · Search: “${data.q}”` : ' · No search filter'} · Newest Publication first</p>
      {data.items.length ? <VirtualList items={data.items} getKey={targetKey} label="Published target results" total={data.total}
        offset={(data.page - 1) * 25} resetKey={`${props.projectId}:${data.kind}:${data.q}:${data.page}`}
        renderItem={target => <article className="document-share-row min-w-0">
          <strong className="break-words">{target.content.title}</strong>
          <p>{target.content.kind === 'document' ? 'Document' : 'Demo'} · Published {publicationTimestamp(target.publication.publishedAt)}</p>
          <Button type="button" variant={selected?.publication.id === target.publication.id ? 'default' : 'neutral'}
            disabled={locked} aria-pressed={selected?.publication.id === target.publication.id}
            onClick={() => { if (!latest.current.disabled && !latest.current.view.denied && target.content.projectId === latest.current.projectId) latest.current.onSelect(target); }}>
            {selected?.publication.id === target.publication.id ? 'Selected Publication' : 'Choose this Publication'}
          </Button>
        </article>} /> : data.total === 0 ? <div className="document-share-publication">
          <strong>{data.q || data.kind !== 'all' ? 'No matching published targets' : 'No published targets yet'}</strong>
          <p>{data.q || data.kind !== 'all' ? 'Try another search or show all content.' : 'Publish a Document or Demo in this Project, then return to choose its immutable copy.'}</p>
          {(data.q || data.kind !== 'all') && <Button type="button" variant="neutral" disabled={locked} onClick={() => { setDraft(''); submit({ kind: 'all', q: '', page: 1 }); }}>Show all content</Button>}
        </div> : <p>No targets are on this page.</p>}
      {data.page > Math.max(1, Math.ceil(data.total / 25)) ? <div className="document-share-publication">
        <p>Page {data.page} is beyond the available results. There are {data.total} matching targets.</p>
        <Button type="button" variant="neutral" disabled={locked} onClick={() => pageTo(Math.max(1, Math.ceil(data.total / 25)))}>{data.total ? 'View last available page' : 'Return to first page'}</Button>
      </div> : data.total > 0 && <CollectionPagination total={data.total} page={data.page} pageSize={25} disabled={locked || draft !== view.query.q} onPage={pageTo} />}
    </>}
  </section>;
}
