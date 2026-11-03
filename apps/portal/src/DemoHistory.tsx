import { ClearFiltersButton } from "@ossie/ui/components/clear-filters-button";
import { collectionReadError } from "./collection-read-error";
import { HistoryEventSummary } from "./HistoryEventSummary";
import { useEffect, useRef, useState } from "react";
import { IconButton } from "@ossie/ui/components/icon-button";
import { BackActionIcon, EditActionIcon, SearchActionIcon } from "@ossie/ui/components/ossie-action-icons";
import { Button } from "@ossie/ui/components/button";
import { Input } from "@ossie/ui/components/input";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@ossie/ui/components/select";
import { VirtualList } from "@ossie/ui/components/virtual-list";
import { CollectionPagination } from "@ossie/ui/components/collection-pagination";
import { EmptyStateIllustration } from "@ossie/ui/components/empty-state-illustration";
import { api, ApiError } from "./api";
import { contentError } from "./content-types";
import { navigate, useBrowserLocation } from "./navigation";
import { DocumentHistoryActors } from "./DocumentHistoryActors";
import { DemoHistoryPreview } from "./DemoHistoryPreview";
import { DemoHistoryDetail } from "./DemoHistoryDetail";
import { DemoRestoreDialog } from "./DemoRestoreDialog";
import { useDemoRestore } from "./useDemoRestore";
import { DEMO_HISTORY_FILTERS, type DemoHistoryList } from "@ossie/shared";
import { historyTime } from "./document-history-types";
import "./document-history.css";

export function DemoHistory({
  contentId,
  projectId,
  actorUserId,
  canRestore,
  onEditor,
  onBack,
  onAccessLost,
  checkAuthority,
}: {
  contentId: string;
  projectId: string;
  actorUserId: string;
  canRestore: boolean;
  onEditor: () => void;
  onBack: () => void;
  onAccessLost: () => void;
  checkAuthority: () => Promise<boolean>;
}) {
  const location = useBrowserLocation(),
    params = new URLSearchParams(location.split("?")[1]);
  const q = params.get("historyQ") ?? "",
    rawType = params.get("historyType") ?? "all";
  const type = DEMO_HISTORY_FILTERS.some(
    (option) => option.value === rawType,
  )
    ? rawType
    : "all";
  const actor = params.get("historyActor") ?? "",
    actorName = params.get("historyActorName") ?? "Selected actor";
  const rawPage = Number(params.get("historyPage"));
  const page =
      Number.isSafeInteger(rawPage) && rawPage >= 1 && rawPage <= 1000000
        ? rawPage
        : 1,
    pageSize = [25, 50, 100].includes(Number(params.get("historyPageSize")))
      ? Number(params.get("historyPageSize"))
      : 25;
  const eventId = params.get("historyEvent");
  const preview = params.get("historyPreview") === "1" && !!eventId;
  const previousPreview = useRef(preview);
  const focusPreviewOnLoad = previousPreview.current && !preview;
  previousPreview.current = preview;
  const query = new URLSearchParams({
    q,
    type,
    actorId: actor,
    page: String(page),
    pageSize: String(pageSize),
  }).toString();
  const [search, setSearch] = useState(q),
    [result, setResult] = useState<DemoHistoryList | null>(null),
    [confirmed, setConfirmed] = useState(""),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [denied, setDenied] = useState(false),
    [actorsOpen, setActorsOpen] = useState(false);
  const alive = useRef(false),
    authorized = useRef(true),
    reads = useRef(0),
    foreground = useRef(false),
    focusPage = useRef(false),
    heading = useRef<HTMLHeadingElement>(null),
    first = useRef(true),
    previousEvent = useRef(eventId);
  const callbacks = useRef({ onAccessLost, checkAuthority });
  callbacks.current = { onAccessLost, checkAuthority };
  const loader = useRef<(background?: boolean) => Promise<void>>(
    async () => {},
  );
  const restoreTrigger = useRef<HTMLButtonElement | null>(null);
  const restore = useDemoRestore({
    actorId: actorUserId, projectId, contentId, canRestore,
    onDenied: async failure => {
      if (!alive.current || !authorized.current) return;
      if (failure instanceof ApiError && failure.status === 401) {
        clearPrivate(true);
        return;
      }
      const version = reads.current;
      try {
        const permitted = await callbacks.current.checkAuthority();
        if (!alive.current || !authorized.current || version !== reads.current) return;
        if (!permitted) clearPrivate(true);
        else setError("Restore is unavailable. Your current authorized history remains available.");
      } catch (reason) {
        if (alive.current && authorized.current && version === reads.current) setError(contentError(reason));
      }
    },
  });
  const restoreOpen = useRef(false);
  restoreOpen.current = restore.view.phase !== "idle";
  function update(
    values: Record<string, string | number | null>,
    replace = false,
  ) {
    if (!alive.current || !authorized.current || restore.blocked) return;
    if (Object.hasOwn(values, "historyEvent") && values.historyEvent !== eventId) {
      restore.close(); values = { ...values, historyPreview: null };
    }
    const next = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(values)) {
      if (value === null || value === "") next.delete(key);
      else next.set(key, String(value));
    }
    navigate(`/projects/${encodeURIComponent(projectId)}?${next}`, replace);
  }
  function clearPrivate(projectLost: boolean) {
    if (!alive.current || !authorized.current) return;
    restore.clear();
    authorized.current = false;
    reads.current++;
    foreground.current = false;
    setResult(null);
    setActorsOpen(false);
    setSearch("");
    setError("");
    setDenied(true);
    setLoading(false);
    const next = new URLSearchParams(window.location.search);
    for (const key of [...next.keys()])
      if (key.startsWith("history") && key !== "history") next.delete(key);
    navigate(`${window.location.pathname}?${next}`, true);
    if (projectLost) callbacks.current.onAccessLost();
  }
  async function failed(
    failure: unknown,
    scope: "list" | "detail" | "actors" = "detail",
  ): Promise<boolean> {
    if (!alive.current || !authorized.current) return true;
    if (failure instanceof ApiError && [401, 403].includes(failure.status)) {
      clearPrivate(true);
      return true;
    }
    if (failure instanceof ApiError && [404, 410].includes(failure.status)) {
      const collectionUnavailable = scope === "list" || scope === "actors";
      // An unavailable collection must not remain visible while its Project
      // authority check is pending or failing.
      if (collectionUnavailable) clearPrivate(false);
      try {
        const permitted = await callbacks.current.checkAuthority();
        if (!alive.current) return true;
        if (collectionUnavailable) {
          if (!permitted) callbacks.current.onAccessLost();
          return true;
        }
        if (!authorized.current) return true;
        if (!permitted) {
          clearPrivate(true);
          return true;
        }
      } catch (reason) {
        if (alive.current && authorized.current) setError(contentError(reason));
      }
      if (collectionUnavailable) return true;
    }
    return false;
  }
  async function load(background = false) {
    if (!authorized.current || (background && foreground.current)) return;
    const sequence = ++reads.current;
    if (!background) {
      foreground.current = true;
      setLoading(true);
    }
    setError("");
    try {
      if (background) {
        const permitted = await callbacks.current.checkAuthority();
        if (!alive.current || !authorized.current || sequence !== reads.current) return;
        if (!permitted) { clearPrivate(true); return; }
      }
      const value = await api<DemoHistoryList>(
        `/api/contents/${encodeURIComponent(contentId)}/history?${query}`,
      );
      if (!alive.current || !authorized.current || sequence !== reads.current)
        return;
      if (
        value.content.id !== contentId ||
        value.content.projectId !== projectId ||
        value.content.kind !== "demo"
      ) {
        clearPrivate(false);
        return;
      }
      setResult(value);
      setConfirmed(query);
      if (restore.view.review && (restore.view.review.content.generation !== value.content.generation ||
          restore.view.review.content.revision !== value.content.revision)) restore.invalidate();
      if (
        !restoreOpen.current && ((first.current && !eventId) || focusPage.current)
      ) {
        first.current = false;
        focusPage.current = false;
        heading.current?.focus();
        heading.current?.scrollIntoView({ block: "nearest" });
      }
      first.current = false;
      if (value.page !== page) update({ historyPage: value.page }, true);
    } catch (failure) {
      if (!alive.current || sequence !== reads.current) return;
      if (await failed(failure, "list")) return;
      if (alive.current && sequence === reads.current)
        setError(collectionReadError(failure, "Demo history"));
    } finally {
      if (alive.current && sequence === reads.current) {
        setLoading(false);
        if (!background) foreground.current = false;
      }
    }
  }
  loader.current = load;
  useEffect(() => {
    alive.current = true;
    authorized.current = true;
    first.current = true;
    foreground.current = false;
    setDenied(false);
    setResult(null);
    setConfirmed("");
    setError("");
    setActorsOpen(false);
    const refresh = () => {
      if (document.visibilityState === "visible") void loader.current(true);
    };
    window.addEventListener("focus", refresh);
    const timer = setInterval(refresh, 30000);
    return () => {
      alive.current = false;
      reads.current++;
      window.removeEventListener("focus", refresh);
      clearInterval(timer);
    };
  }, [contentId, projectId]);
  useEffect(() => {
    void loader.current();
  }, [query, contentId, projectId]);
  const restoredHistoryId = restore.view.outcome?.operation?.historyId;
  useEffect(() => {
    // A confirmed Restore adds a saved event even when the visible Draft is equal.
    // Refresh its list/count immediately rather than waiting for the focus timer.
    if (restoredHistoryId) void loader.current(true);
  }, [restoredHistoryId]);
  useEffect(() => {
    if (previousEvent.current && !eventId && !restoreOpen.current) {
      heading.current?.focus();
      heading.current?.scrollIntoView({ block: "nearest" });
      focusPage.current = false;
    }
    previousEvent.current = eventId;
  }, [eventId]);
  useEffect(() => {
    setSearch(q);
  }, [q]);
  useEffect(() => {
    if (search.trim() === q) return;
    const timer = setTimeout(
      () => update({ historyQ: search.trim(), historyPage: 1 }),
      250,
    );
    return () => clearTimeout(timer);
  }, [search, q]);
  if (denied)
    return (
      <section className="collection-state">
        <EmptyStateIllustration kind="permission" />
        <h1>History is unavailable</h1>
        <p>
          The Demo and its saved-change details have been cleared from this
          view.
        </p>
        <Button onClick={onBack}>Back to saved Draft</Button>
      </section>
    );
  const filtered = !!q || type !== "all" || !!actor,
    stale = !!result && confirmed !== query;
  const detail = eventId && preview && restore.view.phase === "idle" ? (
    <DemoHistoryPreview key={`${contentId}:${projectId}:${eventId}`} contentId={contentId} projectId={projectId} eventId={eventId}
      onClose={() => update({ historyPreview: null })}
      onFailure={failure => failed(failure, "detail")}
      onMediaFailure={async failure => {
        if (await failed(failure, "detail")) return true;
        // Media is Project-scoped; also recheck this content's history authority.
        await loader.current(true);
        return !authorized.current;
      }}
      onLibrary={() => navigate(`/projects/${encodeURIComponent(projectId)}?view=media&from=${encodeURIComponent(location)}`)} />
  ) : eventId ? (
    <DemoHistoryDetail key={`${contentId}:${projectId}:${eventId}`} contentId={contentId} projectId={projectId} eventId={eventId}
      onPreview={() => update({ historyPreview: 1 })} focusPreviewOnLoad={focusPreviewOnLoad}
      suspendFocus={restore.view.phase !== "idle"}
      onRestore={canRestore ? trigger => { restoreTrigger.current = trigger; void restore.review(eventId); } : undefined}
      onBack={() => { focusPage.current = true; update({ historyEvent: null }); }}
      onFailure={failure => failed(failure, "detail")} />
  ) : null;
  return (
    <section
      className={`document-history ${eventId ? "document-history-selected" : ""} ${preview ? "document-history-previewing" : ""}`}
    >
      {!preview && <div className="collection-heading history-heading">
        <div>
          <IconButton variant="neutral" label="Back to saved Draft" onClick={onBack}><BackActionIcon /></IconButton>
          <div className="history-title-group">
            <h1 ref={heading} tabIndex={-1}>{result?.content.title ?? "Demo history"}</h1>
            <p className="history-context-label">Demo history</p>
          </div>
        </div>
        <IconButton variant="neutral" label="Open current editor" onClick={onEditor}><EditActionIcon /></IconButton>
      </div>}
      {!preview && <p className="content-meta">Opening history ends the editor’s local Undo session.</p>}
      <div className="document-history-layout">
        {detail ?? <section
          className="workspace-card document-history-list"
          aria-busy={loading}
        >
          <form
            className="document-history-filters"
            onSubmit={(event) => {
              event.preventDefault();
              update({ historyQ: search.trim(), historyPage: 1 });
            }}
          >
            <div className="collection-search">
              <label htmlFor="history-search" className="sr-only">
                Search saved changes
              </label>
              <SearchActionIcon />
              <Input
                id="history-search"
                value={search}
                maxLength={2000}
                placeholder="Search saved changes"
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <label className="document-history-type">
              Change type
              <Select
                items={DEMO_HISTORY_FILTERS}
                value={type}
                onValueChange={(value) => {
                  if (value !== null)
                    update({ historyType: value, historyPage: 1 });
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DEMO_HISTORY_FILTERS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            <Button
              type="button"
              variant="neutral"
              onClick={() => setActorsOpen(true)}
            >
              Actor: {actor ? actorName : "Anyone"}
            </Button>
            <IconButton type="submit" variant="neutral" label="Search saved changes"><SearchActionIcon /></IconButton>
            {(filtered || search !== q) && <ClearFiltersButton variant="neutral" label="Clear search & filters"
              onClick={() => {
                setSearch("");
                update({ historyQ: null, historyType: null, historyActor: null, historyActorName: null, historyPage: 1 });
              }} />}
          </form>
          <p role="status" className="sr-only">
            {loading && !result
              ? "Loading saved changes…"
              : !result
                ? "Count unavailable"
                : `${result.total} ${filtered ? "matching " : ""}saved change${result.total === 1 ? "" : "s"} · ${result.totalAll} total`}
            {stale || (error && result) ? " · Last confirmed results" : ""}
            {loading && result ? " · Updating…" : ""}
          </p>
          {error && (
            <div className="form-error" role="alert">
              <p>{error}</p>
              <Button variant="neutral" onClick={() => void load()}>
                Retry history
              </Button>
            </div>
          )}
          {loading && !result ? (
            <div className="document-history-skeleton" aria-hidden="true">
              {[0, 1, 2, 3].map((key) => (
                <div className="document-history-loading-row" key={key} />
              ))}
            </div>
          ) : result?.items.length ? (
            <div className="document-history-roster">
            <div className="document-history-row-labels" aria-hidden="true"><span>Change</span><span>Person</span><span>Date</span></div>
            <VirtualList
              rowGap={0}
              items={result.items}
              getKey={(event) => event.id}
              resetKey={confirmed}
              hideKeyboardHelp
              label="Saved Demo changes"
              total={result.total}
              offset={(result.page - 1) * result.pageSize}
              renderItem={(event) => (
                <button
                  className="document-history-event"
                  aria-current={event.id === eventId ? "true" : undefined}
                  onClick={() =>
                    update({ historyEvent: event.id })
                  }
                >
                  <span className="document-history-change-summary" title={event.summary}>
                    <strong title={event.label}>{event.label}</strong>
                    <HistoryEventSummary label={event.label} summary={event.summary} />
                  </span>
                  <span className="document-history-person" title={event.actor.name}>{event.actor.name}</span>
                  <time dateTime={event.createdAt}>{historyTime(event.createdAt)}</time>
                </button>
              )}
            />
            </div>
          ) : (
            !loading &&
            !error && (
              <div className="collection-state">
                <EmptyStateIllustration kind="history" />
                <h2>
                  {result?.totalAll === 0
                    ? "No saved changes to show"
                    : "No matching changes"}
                </h2>
                <p>
                  {result?.totalAll === 0
                    ? "Saved changes appear with their actor and time."
                    : "Try another search term or clear the filters."}
                </p>
              </div>
            )
          )}
          {result && result.total > 0 && (
            <CollectionPagination
              total={result.total}
              page={result.page}
              pageSize={result.pageSize}
              disabled={loading}
              onPage={(value) => {
                focusPage.current = true;
                update({ historyPage: value });
              }}
              onPageSize={(value) => {
                focusPage.current = true;
                update({ historyPageSize: value, historyPage: 1 });
              }}
            />
          )}
        </section>}
      </div>
      <DemoRestoreDialog view={restore.view} onClose={restore.close}
        onReview={() => { if (restore.view.historyId) void restore.review(restore.view.historyId); }}
        onSubmit={() => void restore.submit()} onCheck={() => void restore.check()}
        onEditor={() => { restore.close(); onEditor(); }}
        onLibrary={() => { restore.close(); navigate(`/projects/${encodeURIComponent(projectId)}?view=media&from=${encodeURIComponent(location)}`); }}
        onEvent={id => { restore.close(); update({ historyEvent: id, historyPreview: null, historyPage: 1 }); }}
        finalFocus={() => restoreTrigger.current?.isConnected && !restoreTrigger.current.disabled ? restoreTrigger.current : heading.current} />
      {actorsOpen && (
        <DocumentHistoryActors
          contentKind="demo"
          contentId={contentId}
          onChoose={(value) => {
            setActorsOpen(false);
            update({
              historyActor: value?.id ?? null,
              historyActorName: value?.name ?? null,
              historyPage: 1,
            });
          }}
          onClose={() => setActorsOpen(false)}
          onFailure={(failure) => failed(failure, "actors")}
        />
      )}
    </section>
  );
}
