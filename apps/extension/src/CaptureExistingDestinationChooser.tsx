import { useEffect, useId, useRef, useState } from "react";
import type { CaptureDestination, CaptureGapNeighbor, CaptureGapReview, DraftKind } from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import { Input } from "@ossie/ui/components/input";
import { Field } from "@ossie/ui/components/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ossie/ui/components/select";
import { CollectionPagination } from "@ossie/ui/components/collection-pagination";
import { VirtualList } from "@ossie/ui/components/virtual-list";
import { Search, Check } from "lucide-react";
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
  const entryName = kind === "demo" ? "Screens" : "blocks";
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
      <p>{view ? "This destination is unavailable. Restore the connection or current Project access before checking again." : `Checking the current connection for existing ${contentName} choices…`}</p>
      <Button variant="neutral" onClick={() => { if (currentKey.current === key) onAuthorityLost(); }} disabled={disabled}>Refresh connection</Button>
    </div> : <>
      <Field id={`${id}-search`} label={`Search ${contentName}s in this Project`}>
        <div className="extension-search"><Search aria-hidden="true" /><Input id={`${id}-search`} type="search" maxLength={2000} value={search} disabled={disabled} onChange={event => { if (currentClient()) { searchNow.current = event.target.value; checked.current(null); setSearch(event.target.value); } }} onCompositionStart={() => { if (!currentClient()) return; composition.current = true; checked.current(null); setComposing(true); }} onCompositionEnd={event => { if (!currentClient()) return; composition.current = false; setComposing(false); setSearch(event.currentTarget.value); }} onKeyDown={event => {
          if (currentClient() && event.key === "Enter" && !composition.current && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229) { event.preventDefault(); searchContents(); }
        }} /></div>
      </Field>
      <div className="capture-destination-search-actions"><Button variant="neutral" disabled={disabled || composing} onClick={() => searchContents()}>Search {contentName}s</Button>
        {(search || view.query.q) && <Button variant="neutral" disabled={disabled || composing} onClick={() => { if (!currentClient()) return; setSearch(""); searchContents(""); }}>Clear search</Button>}
      </div>
      {editing && <p role="status">Updating the search… Previous choices cannot be selected.</p>}
      {view.query.q && <p>Applied search: “{view.query.q}”</p>}
      {view.loading && <p role="status">{view.loading === "contents" ? `Checking available ${contentName}s…` : view.loading === "parents" ? `Loading ${parentName}s…` : view.loading === "entries" ? "Loading exact positions…" : "Checking the selected destination…"}</p>}
      {view.error && <div className="extension-status" data-state="error" role="alert"><p>{view.error}</p>
        <Button variant="neutral" disabled={pending} onClick={() => void currentClient()?.loadContents(view.query)}>{view.stale ? "Load current choices" : "Retry destination choices"}</Button>
      </div>}
      {view.contents && <>
        <p ref={resultsHeading} tabIndex={-1} role="status">{view.contents.total} matching {contentName}s · {view.contents.totalAll} eligible {contentName}s</p>
        {!view.contents.total ? <div className="extension-empty">
          <EmptyStateIllustration kind={kind === "demo" ? "demos" : "documents"} />
          <h3>{view.contents.totalAll ? `No matching ${contentName}s` : `No eligible ${contentName}s`}</h3>
          <p>{view.contents.totalAll ? `No ${contentName} matches this literal search. Change or clear your search.` : `There are no ${contentName}s available for this capture destination in the selected Project.`}</p>
          {!view.contents.totalAll && <Button variant="neutral" disabled={disabled} onClick={() => { if (currentClient()) onChooseNew(); }}>Choose New {contentName}</Button>}
        </div> : <>
          <h3>Choose a {contentName}</h3>
          <VirtualList items={view.contents.items} getKey={content => content.id} total={view.contents.total} offset={(view.contents.page - 1) * view.contents.pageSize} resetKey={`${key}:${view.query.q}:${view.contents.page}:${view.contents.pageSize}`} label={`${contentName} capture destinations`} renderItem={content => <Button className="extension-choice" variant="neutral" disabled={pending} aria-pressed={view.content?.id === content.id} onClick={() => void currentClient()?.selectContent(content.id)}><span>{content.title}</span>{view.content?.id === content.id ? <Check aria-label="Selected" /> : <span>Choose</span>}</Button>} />
          <CollectionPagination ariaLabel={`${contentName} destination pages`} total={view.contents.total} page={view.contents.page} pageSize={view.contents.pageSize} disabled={pending} onPage={page => { if (!currentClient()) return; focusPage.current = true; void currentClient()?.loadContents({ ...view.query, page }); }} onPageSize={pageSize => {
            if (currentClient() && (pageSize === 25 || pageSize === 50 || pageSize === 100)) { focusPage.current = true; void currentClient()?.loadContents({ ...view.query, page: 1, pageSize }); }
          }} />
        </>}
      </>}
      {view.parents && <>
        <Field id={`${id}-section`} label={parentName}>
          <Select value={view.parent?.id ?? null} disabled={pending} onValueChange={value => { if (typeof value === "string") void currentClient()?.selectParent(value); }}>
            <SelectTrigger id={`${id}-section`}><SelectValue placeholder={`Choose a ${parentName}`}>{view.parent ? `${view.parent.title} · ${view.parent.entryCount} ${entryName}` : undefined}</SelectValue></SelectTrigger>
            <SelectContent>{view.parents.items.map(parent => <SelectItem key={parent.id} value={parent.id}>{parent.title} · {parent.entryCount} {entryName}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
        <CollectionPagination ariaLabel={`${parentName} pages`} total={view.parents.total} page={view.parents.page} pageSize={view.parents.pageSize} disabled={pending} onPage={page => { if (!currentClient()) return; focusPage.current = true; void currentClient()?.loadParents(page); }} />
      </>}
      {view.entries && <>
        <Field id={`${id}-gap`} label={`Insert captured ${capturedName} in ${view.parent?.title ?? `this ${parentName}`}`}>
          <Select value={view.gap?.position ?? null} disabled={pending} onValueChange={value => { if (typeof value === "number") currentClient()?.selectGap(value); }}>
            <SelectTrigger id={`${id}-gap`}><SelectValue placeholder="Choose an exact position">{view.gap ? gapLabel(view.gap) : undefined}</SelectValue></SelectTrigger>
            <SelectContent>{view.gaps.map(gap => <SelectItem key={gap.position} value={gap.position}>{gapLabel(gap)}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
        <p>Every visible gap on this page is available. Pages follow the {parentName}’s {kind === "demo" ? "Screen" : "block"} order; the end appears on the final page.</p>
        <CollectionPagination ariaLabel="Insertion position pages" total={view.entries.total} page={view.entries.page} pageSize={view.entries.pageSize} disabled={pending} onPage={page => { if (!currentClient()) return; focusPage.current = true; void currentClient()?.loadEntries(page); }} />
      </>}
      {view.gap && <Button variant="neutral" disabled={pending} onClick={() => { if (!currentClient()) return; focusReview.current = true; void currentClient()?.review(); }}>Review exact destination</Button>}
      {view.review && !editing && !composing && <div ref={reviewCard} className="capture-scope" role="status"><h3 ref={reviewHeading} tabIndex={-1}>Destination checked · capture has not started</h3>
        <span>{view.review.content.title}</span><span>{parentName}: {view.review.gap.parent.title}</span><span>{gapLabel(view.review.gap)}</span>
        <p>This is a read-only destination review. It does not reserve the position or add captured {capturedName}.</p>
      </div>}
    </>}
    <p>The checked {contentName}, {parentName} and gap stay fixed during capture. Finish checks that original destination again.</p>
  </section>;
}
