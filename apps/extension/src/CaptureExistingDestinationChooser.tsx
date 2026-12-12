import { useEffect, useId, useRef, useState } from "react";
import type { CaptureDestination, CaptureGapNeighbor, CaptureGapReview, CaptureParentChoice, DraftKind } from "@ossie/shared";
import { ClearFiltersButton } from "@ossie/ui/components/clear-filters-button";
import { IconButton } from "@ossie/ui/components/icon-button";
import { Button } from "@ossie/ui/components/button";
import { Input } from "@ossie/ui/components/input";
import { Field } from "@ossie/ui/components/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ossie/ui/components/select";
import { CollectionPagination } from "@ossie/ui/components/collection-pagination";
import { VirtualList } from "@ossie/ui/components/virtual-list";
import { Search, Pencil, RefreshCw, Plus } from "lucide-react";
import { EmptyStateIllustration } from "@ossie/ui/components/empty-state-illustration";
import { CaptureDestinationChooser } from "./capture-destination-chooser";
import type { ConnectionState } from "./extension-types";

function neighborLabel(value: CaptureGapNeighbor) {
  const kind = value.type === "screen" ? `Screen ${value.ordinal}` : value.type === "step" ? `Step ${value.ordinal ?? value.position}` : value.type.charAt(0).toUpperCase() + value.type.slice(1);
  return `${kind}${value.title === null ? "" : ` · ${value.title}`}`;
}
function gapLabel(gap: CaptureGapReview) {
  if (!gap.previous && !gap.next) return `Empty ${gap.kind === "demo" ? "Chapter" : "Section"} · first position`;
  const before = gap.previous ? `After ${neighborLabel(gap.previous)}` : "At the start";
  const after = gap.next ? `Before ${neighborLabel(gap.next)}` : "At the end";
  return `${before} — ${after}`;
}

/** An explicit checked review supplies Start; every selection change retires it. */
export function CaptureExistingDestinationChooser({ kind, connection, disabled, onAuthorityLost, onChooseNew, onChecked }: {
  kind: DraftKind; connection: ConnectionState; disabled: boolean; onAuthorityLost(): void; onChooseNew(): void; onChecked(destination: Extract<CaptureDestination, { type: "existing" }> | null): void;
}) {
  const id = useId();
  const contentName = kind === "demo" ? "Demo" : "Document";
  const parentName = kind === "demo" ? "Chapter" : "Section";
  const entryName = kind === "demo" ? "Screen" : "block";
  const parentLabel = (parent: CaptureParentChoice) =>
    `${parent.title} · ${parent.entryCount} ${entryName}${parent.entryCount === 1 ? "" : "s"}`;
  const capturedName = kind === "demo" ? "Screens" : "Steps";
  const key = JSON.stringify([kind, connection]);
  const currentKey = useRef(key);
  currentKey.current = key;
  const [snapshot, setSnapshot] = useState<{ key: string; client: CaptureDestinationChooser } | null>(null);
  const [, redraw] = useState(0);
  const [search, setSearch] = useState("");
  const [composing, setComposing] = useState(false);
  const composition = useRef(false);
  const client = useRef<CaptureDestinationChooser | null>(null);
  const checked = useRef(onChecked); checked.current = onChecked;
  const searchNow = useRef(search); searchNow.current = search;
  const disabledNow = useRef(disabled); disabledNow.current = disabled;
  const lost = useRef(onAuthorityLost);
  const resultsHeading = useRef<HTMLParagraphElement>(null);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const reviewCard = useRef<HTMLDivElement>(null);
  const focusPage = useRef(false);
  const focusReview = useRef(false);
  lost.current = onAuthorityLost;
  useEffect(() => {
    let active = true;
    const current = new CaptureDestinationChooser(connection, kind, () => {
      if (active && currentKey.current === key) {
        const state = current.view;
        checked.current(!disabledNow.current && !composition.current && searchNow.current.trim() === state.query.q &&
          state.available && !state.denied && !state.loading && !state.error && state.review ? state.destination : null);
        redraw(value => value + 1);
      }
    }, () => { if (active && currentKey.current === key) lost.current(); });
    checked.current(null);
    client.current = current;
    setSearch(""); setComposing(false); composition.current = false; focusPage.current = false; focusReview.current = false; setSnapshot({ key, client: current });
    void current.loadContents();
    return () => { active = false; checked.current(null); current.dispose(); if (client.current === current) client.current = null; };
  }, [key]);
  useEffect(() => {
    const expires = Date.parse(connection.sessionExpiresAt ?? "");
    if (!Number.isFinite(expires)) return;
    let timer: number;
    let retired = false;
    function schedule() {
      if (retired) return;
      const remaining = expires - Date.now();
      if (remaining <= 0) { checked.current(null); redraw(value => value + 1); return; }
      timer = window.setTimeout(schedule, Math.min(2147483647, remaining + 1));
    }
    schedule();
    return () => { retired = true; window.clearTimeout(timer); };
  }, [key]);
  // A rendered scope replacement withholds old labels before effect cleanup runs.
  const view = snapshot?.key === key ? snapshot.client.view : null;
  // Old event closures must never operate the replacement kind or connection.
  function currentClient() {
    return currentKey.current === key && snapshot?.key === key && snapshot.client === client.current ? snapshot.client : null;
  }
  const editing = !!view && search.trim() !== view.query.q;
  const pending = disabled || !!view?.loading || editing;
  useEffect(() => {
    if (disabled || composing || !view?.available || view.denied || !editing) return;
    const timer = window.setTimeout(() => { if (!composition.current) void currentClient()?.loadContents({ q: search, page: 1, pageSize: view.query.pageSize }); }, 300);
    return () => window.clearTimeout(timer);
  }, [search, key, view?.available, view?.denied, view?.query.q, view?.query.pageSize, disabled, composing]);
  useEffect(() => {
    if (focusPage.current && view && !view.loading) {
      focusPage.current = false;
      resultsHeading.current?.focus(); resultsHeading.current?.scrollIntoView({ block: "nearest" });
    }
    if (focusReview.current && view?.review && !view.loading && !editing && !composing) {
      focusReview.current = false;
      reviewHeading.current?.focus({ preventScroll: true });
      reviewCard.current?.scrollIntoView({ block: "nearest" });
    }
  }, [view]);
  function searchContents(q = search) {
    if (disabled || composition.current || !view?.available || view.denied) return;
    void currentClient()?.loadContents({ q, page: 1, pageSize: view.query.pageSize });
  }
  return <section className="capture-destination-chooser" aria-label={`Existing ${contentName} destination`}>
    {!view || !view.available || view.denied ? <div className="extension-status" role="status">
      <p>{view ? "Check your connection and Project access." : `Checking Project access…`}</p>
      <IconButton label="Refresh connection" variant="neutral" onClick={() => { if (currentKey.current === key) onAuthorityLost(); }} disabled={disabled}><RefreshCw aria-hidden="true" /></IconButton>
    </div> : <>
      {view.content ? <Button variant="outline" className="extension-choice"
        aria-label={`Change ${contentName}: ${view.content.title}`} disabled={pending}
        onClick={() => {
          void currentClient()?.loadContents(view.query);
          requestAnimationFrame(() => document.getElementById(`${id}-search`)?.focus());
        }}>
        <span>{view.content.title}</span><Pencil aria-hidden="true" />
      </Button> : <Field id={`${id}-search`} label={`Search ${contentName}s in this Project`}>
        <div className="extension-search-row">
          <div className="extension-search">
            <Search aria-hidden="true" />
            <Input id={`${id}-search`} type="text" role="searchbox" inputMode="search" maxLength={2000} value={search} disabled={disabled}
              onChange={event => {
                if (!currentClient()) return;
                searchNow.current = event.target.value;
                checked.current(null);
                setSearch(event.target.value);
              }}
              onCompositionStart={() => {
                if (!currentClient()) return;
                composition.current = true;
                checked.current(null);
                setComposing(true);
              }}
              onCompositionEnd={event => {
                if (!currentClient()) return;
                composition.current = false;
                setComposing(false);
                setSearch(event.currentTarget.value);
              }}
              onKeyDown={event => {
                if (currentClient() && event.key === "Enter" && !composition.current && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229) {
                  event.preventDefault();
                  searchContents();
                }
              }}
            />
          </div>
          {(search || view.query.q) && <ClearFiltersButton label="Clear search" variant="neutral" disabled={disabled || composing}
            onClick={() => {
              if (!currentClient()) return;
              searchNow.current = "";
              setSearch("");
              searchContents("");
              document.getElementById(`${id}-search`)?.focus();
            }}
          />}
        </div>
      </Field>}
      {editing && <p role="status">Updating results…</p>}
      {view.query.q && <p className="sr-only">Applied search: “{view.query.q}”</p>}
      {view.loading && <p role="status">{view.loading === "contents" ? `Checking available ${contentName}s…` : view.loading === "parents" ? `Loading ${parentName}s…` : view.loading === "entries" ? "Loading exact positions…" : "Checking the selected destination…"}</p>}
      {view.error && <div className="extension-status" data-state="error" role="alert"><p>{view.error}</p>
        <IconButton label={view.stale ? "Load current choices" : "Retry destination choices"} variant="neutral" disabled={pending} onClick={() => void currentClient()?.loadContents(view.query)}><RefreshCw aria-hidden="true" /></IconButton>
      </div>}
      {view.contents && !view.content && <>
        <p className="sr-only" ref={resultsHeading} tabIndex={-1} role="status">{view.contents.total} matching {contentName}s · {view.contents.totalAll} eligible {contentName}s</p>
        {!view.contents.total ? <div className="extension-empty">
          <EmptyStateIllustration kind={kind === "demo" ? "demos" : "documents"} />
          <h3>{view.contents.totalAll ? `No matching ${contentName}s` : `No eligible ${contentName}s`}</h3>
          <p>{view.contents.totalAll ? `Try a different search.` : `Choose a new ${contentName} to continue.`}</p>
          {!view.contents.totalAll && <IconButton label={`Choose New ${contentName}`} variant="neutral" disabled={disabled} onClick={() => { if (currentClient()) onChooseNew(); }}><Plus aria-hidden="true" /></IconButton>}
        </div> : <>

          <VirtualList items={view.contents.items} getKey={content => content.id} total={view.contents.total} offset={(view.contents.page - 1) * view.contents.pageSize} resetKey={`${key}:${view.query.q}:${view.contents.page}:${view.contents.pageSize}`} label={`${contentName} capture destinations`} renderItem={content => <Button className="extension-choice" variant="ghost" disabled={pending} onClick={async () => {
            await currentClient()?.selectContent(content.id);
            if (currentClient()?.view.content?.id === content.id)
              requestAnimationFrame(() => document.getElementById(`${id}-section`)?.focus());
          }}><span>{content.title}</span></Button>} />
          {view.contents.total > view.contents.pageSize && <CollectionPagination compact ariaLabel={`${contentName} destination pages`} total={view.contents.total} page={view.contents.page} pageSize={view.contents.pageSize} disabled={pending} onPage={page => { if (!currentClient()) return; focusPage.current = true; void currentClient()?.loadContents({ ...view.query, page }); }} onPageSize={pageSize => {
            if (currentClient() && (pageSize === 25 || pageSize === 50 || pageSize === 100)) { focusPage.current = true; void currentClient()?.loadContents({ ...view.query, page: 1, pageSize }); }
          }} />}
        </>}
      </>}
      {view.parents && <>
        <Field id={`${id}-section`} label={parentName}>
          <Select value={view.parent?.id ?? null} disabled={pending} onValueChange={value => { if (typeof value === "string") void currentClient()?.selectParent(value); }}>
            <SelectTrigger id={`${id}-section`}><SelectValue placeholder={`Choose a ${parentName}`}>{view.parent ? parentLabel(view.parent) : undefined}</SelectValue></SelectTrigger>
            <SelectContent>{view.parents.items.map(parent => <SelectItem key={parent.id} value={parent.id}>{parentLabel(parent)}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
        {view.parents.total > view.parents.pageSize && <CollectionPagination compact ariaLabel={`${parentName} pages`} total={view.parents.total} page={view.parents.page} pageSize={view.parents.pageSize} disabled={pending} onPage={page => { if (!currentClient()) return; focusPage.current = true; void currentClient()?.loadParents(page); }} />}
      </>}
      {view.entries && <>
        <Field id={`${id}-gap`} label={`Insert captured ${capturedName} in ${view.parent?.title ?? `this ${parentName}`}`}>
          <Select value={view.gap?.position ?? null} disabled={pending} onValueChange={value => {
            const chooser = currentClient();
            if (typeof value !== "number" || !chooser || pending) return;
            chooser.selectGap(value);
            if (chooser.view.gap?.position !== value) return;
            focusReview.current = true;
            void chooser.review();
          }}>
            <SelectTrigger id={`${id}-gap`}><SelectValue placeholder="Choose an exact position">{view.gap ? gapLabel(view.gap) : undefined}</SelectValue></SelectTrigger>
            <SelectContent>{view.gaps.map(gap => <SelectItem key={gap.position} value={gap.position}>{gapLabel(gap)}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
        {view.entries.total > view.entries.pageSize && <CollectionPagination compact ariaLabel="Insertion position pages" total={view.entries.total} page={view.entries.page} pageSize={view.entries.pageSize} disabled={pending} onPage={page => { if (!currentClient()) return; focusPage.current = true; void currentClient()?.loadEntries(page); }} />}
      </>}
      {view.review && !editing && !composing && <div ref={reviewCard} className="capture-scope" role="status"><h3 ref={reviewHeading} tabIndex={-1}>Destination checked</h3>
        <span>{view.review.content.title}</span><span>{parentName}: {view.review.gap.parent.title}</span><span>{gapLabel(view.review.gap)}</span>
        <p>Ossie will check this position again before saving.</p>
      </div>}
    </>}

  </section>;
}
