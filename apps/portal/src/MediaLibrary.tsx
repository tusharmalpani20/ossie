import { ClearFiltersButton } from "@ossie/ui/components/clear-filters-button";
import { unconfirmedCollectionRead } from "./collection-read-error";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Search, Upload } from "lucide-react";
import { Button } from "@ossie/ui/components/button";
import { IconButton } from "@ossie/ui/components/icon-button";
import { Input } from "@ossie/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@ossie/ui/components/select";
import { CollectionPagination } from "@ossie/ui/components/collection-pagination";
import { VirtualList } from "@ossie/ui/components/virtual-list";
import { EmptyStateIllustration } from "@ossie/ui/components/empty-state-illustration";
import { api, ApiError } from "./api";
import type { Project } from "./projects-api";
import {
  beforeNavigateEvent,
  navigate,
  useBrowserLocation,
} from "./navigation";
import { MediaUploads } from "./MediaUploads";
import { MediaDetail } from "./MediaDetail";
import { MediaThumbnailPreview } from "./MediaThumbnailPreview";
import {
  mediaBytes,
  mediaFilterDescription,
  mediaError,
  mediaUUID,
  type MediaAsset,
  type MediaPage,
} from "./media-types";
import "./media.css";
import "./media-library-gallery.css";
const filters = [
  { value: "all", label: "All media" },
  { value: "screenshots", label: "Screenshots" },
  { value: "images", label: "Images & GIFs" },
  { value: "unused", label: "Unused" },
];
export function MediaLibrary({
  project,
  onProject,
  onBack,
  onAccessLost,
}: {
  project: Project;
  onProject: (project: Project) => void;
  onBack: () => void;
  onAccessLost: () => void;
}) {
  const route = useBrowserLocation(),
    params = new URLSearchParams(route.split("?")[1]);
  const q = params.get("mediaQ") ?? "";
  const filter = filters.some(
    (item) => item.value === params.get("mediaFilter"),
  )
    ? params.get("mediaFilter")!
    : "all";
  const sort = params.get("mediaSort") === "name" ? "name" : "newest";
  const page = Math.max(1, Number(params.get("mediaPage")) || 1);
  const pageSize = [25, 50, 100].includes(Number(params.get("mediaPageSize")))
    ? Number(params.get("mediaPageSize"))
    : 25;
  const selected = params.get("mediaAsset");
  const query = new URLSearchParams({
    q,
    filter,
    sort,
    page: String(page),
    pageSize: String(pageSize),
  }).toString();
  const path = `/api/projects/${encodeURIComponent(project.id)}/media`;
  const key = `ossie:media-upload-operations:${project.id}`;
  const collection = useRef<HTMLDivElement>(null), [columns, setColumns] = useState(1);
  const [draft, setDraft] = useState(q);
  const [result, setResult] = useState<MediaPage | null>(null);
  const [confirmedQuery, setConfirmedQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string } | null>(null);
  const [notice, setNotice] = useState("");
  const [denied, setDenied] = useState(false);
  const [authorityError, setAuthorityError] = useState("");
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(() => {
    try {
      const ids = JSON.parse(sessionStorage.getItem(key) ?? "[]");
      return (
        Array.isArray(ids) &&
        ids.some((id) => typeof id === "string" && mediaUUID.test(id))
      );
    } catch {
      return false;
    }
  });
  const alive = useRef(false),
    epoch = useRef(0),
    reads = useRef(0),
    blocked = useRef(false),
    authorized = useRef(true);
  const heading = useRef<HTMLHeadingElement>(null),
    focusPage = useRef(false),
    trigger = useRef<HTMLButtonElement | null>(null);
  const callbacks = useRef({ onAccessLost, onProject });
  callbacks.current = { onAccessLost, onProject };
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      epoch.current++;
      reads.current++;
    };
  }, []);
  const loseAccess = useCallback(() => {
    if (!alive.current) return;
    authorized.current = false;
    epoch.current++;
    reads.current++;
    blocked.current = false;
    setBusy(false);
    setResult(null);
    setError(null);
    setNotice("");
    setUploadOpen(false);
    setDenied(true);
    setLoading(false);
    try {
      sessionStorage.removeItem(key);
    } catch {}
    callbacks.current.onAccessLost();
  }, [key]);
  const checkAuthority = useCallback(async () => {
    try {
      const value = await api<{ project: Project }>(
        `/api/projects/${encodeURIComponent(project.id)}`,
      );
      if (!alive.current || !authorized.current) return false;
      setAuthorityError("");
      callbacks.current.onProject(value.project);
      return true;
    } catch (failure) {
      if (
        failure instanceof ApiError &&
        [401, 403, 404].includes(failure.status)
      )
        loseAccess();
      else if (alive.current && authorized.current)
        setAuthorityError(mediaError(failure));
      return false;
    }
  }, [project.id, loseAccess]);
  function update(
    values: Record<string, string | number | null>,
    replace = false,
  ) {
    if (blocked.current) return;
    const next = new URLSearchParams(location.search);
    for (const [name, value] of Object.entries(values))
      value === null || value === ""
        ? next.delete(name)
        : next.set(name, String(value));
    navigate(`${location.pathname}?${next}`, replace);
  }
  function setBlocking(value: boolean) {
    // Repeated clean-state notifications must not disable the dialog's return
    // target with an unnecessary collection reload.
    if (!authorized.current || blocked.current === value) return;
    blocked.current = value;
    epoch.current++;
    reads.current++;
    setBusy(value);
    if (!value) setRetry((v) => v + 1);
  }
  useEffect(() => {
    const guard = (event: Event) => {
      if (blocked.current) {
        event.preventDefault();
        setNotice(
          "Review unsaved or unconfirmed media changes before leaving.",
        );
      }
    };
    const unload = (event: BeforeUnloadEvent) => {
      if (blocked.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener(beforeNavigateEvent, guard);
    window.addEventListener("beforeunload", unload);
    return () => {
      window.removeEventListener(beforeNavigateEvent, guard);
      window.removeEventListener("beforeunload", unload);
    };
  }, []);
  useEffect(() => setDraft(q), [q]);
  useEffect(() => {
    if (draft === q || blocked.current) return;
    const timer = setTimeout(
      () => update({ mediaQ: draft, mediaPage: 1 }, true),
      300,
    );
    return () => clearTimeout(timer);
  }, [draft, q]);
  useEffect(() => {
    if (denied || blocked.current) return;
    const sequence = ++reads.current,
      generation = epoch.current;
    setLoading(true);
    setError(null);
    void api<MediaPage>(`${path}?${query}`)
      .then((value) => {
        if (
          !alive.current ||
          sequence !== reads.current ||
          generation !== epoch.current
        )
          return;
        setResult(value);
        setConfirmedQuery(query);
        if (value.page !== page) update({ mediaPage: value.page }, true);
        if (focusPage.current) {
          focusPage.current = false;
          requestAnimationFrame(() => {
            heading.current?.focus({ preventScroll: true });
            heading.current?.scrollIntoView({ block: "start" });
          });
        }
      })
      .catch(async (failure) => {
        if (
          !alive.current ||
          sequence !== reads.current ||
          generation !== epoch.current
        )
          return;
        if (
          failure instanceof ApiError &&
          [401, 403, 404].includes(failure.status)
        )
          await checkAuthority();
        if (
          alive.current &&
          authorized.current &&
          sequence === reads.current &&
          generation === epoch.current
        ) {
          setResult(null);
          setError({ message: unconfirmedCollectionRead(failure) ? "" : mediaError(failure) });
        }
      })
      .finally(() => {
        if (
          alive.current &&
          sequence === reads.current &&
          generation === epoch.current
        )
          setLoading(false);
      });
  }, [path, query, retry, denied]);
  useEffect(() => {
    const fresh = async () => {
      if (document.visibilityState !== "visible" || !authorized.current) return;
      if ((await checkAuthority()) && !blocked.current && alive.current)
        setRetry((v) => v + 1);
    };
    window.addEventListener("focus", fresh);
    const timer = setInterval(fresh, 30000);
    return () => {
      window.removeEventListener("focus", fresh);
      clearInterval(timer);
    };
  }, [checkAuthority]);
  function saved(_asset: MediaAsset) {
    if (authorized.current) setRetry((v) => v + 1);
  }
  function missing() {
    if (!authorized.current) return;
    blocked.current = false;
    setBusy(false);
    epoch.current++;
    reads.current++;
    setNotice("This asset is no longer available.");
    update({ mediaAsset: null });
    setRetry((v) => v + 1);
  }
  useLayoutEffect(() => {
    const node = collection.current;
    if (!node || denied) return;
    const resize = () => {
      const width = node.clientWidth;
      setColumns(width >= 1160 ? 4 : width >= 780 ? 3 : width >= 440 ? 2 : 1);
    };
    resize();
    const observer = new ResizeObserver(resize); observer.observe(node);
    return () => observer.disconnect();
  }, [denied]);
  const returnFocus = () =>
    trigger.current?.isConnected && !trigger.current.disabled
      ? trigger.current
      : (heading.current ?? document.getElementById("media-library-title"));
  if (denied)
    return (
      <section className="media-state">
        <EmptyStateIllustration kind="permission" />
        <h1>Media Library is unavailable</h1>
        <p>Choose a Project you can access.</p>
        <Button onClick={onBack}>Back to Projects</Button>
      </section>
    );
  const filtered = !!q || filter !== "all";
  const stale = !!result && confirmedQuery !== query;
  const trueEmpty =
    !!result &&
    result.totalAll === 0 &&
    !loading &&
    !stale &&
    !error &&
    !authorityError;
  return (
    <section className="media-library media-library-gallery">
      <header className="media-heading">
        <div className="media-heading-copy">
          <h1 className="workspace-page-title" id="media-library-title" tabIndex={-1}>
            Media Library
          </h1>
        </div>
        <div className="media-heading-actions">
          <IconButton
            label="Upload files"
            disabled={busy || !!authorityError || !result}
            onClick={(event) => {
              trigger.current = event.currentTarget;
              setUploadOpen(true);
            }}
          >
            <Upload aria-hidden="true" />
          </IconButton>
        </div>
      </header>
      {notice && <p role="status">{notice}</p>}
      {authorityError && (
        <div className="ossie-alert" role="alert">
          Project access could not be refreshed: {authorityError}. Displayed
          media is last confirmed; changes are disabled.
          <Button variant="neutral" onClick={() => void checkAuthority()}>
            Retry access refresh
          </Button>
        </div>
      )}
      {uploadOpen && !result && (
        <p role="status">
          Unconfirmed uploads need review. Loading this instance's upload limit…
        </p>
      )}
      <div ref={collection} className="workspace-card media-collection" aria-busy={loading}>
        <form className="media-controls collection-toolbar" onSubmit={(event) => {
          event.preventDefault();
          update({ mediaQ: draft, mediaPage: 1 });
        }}>
          <div>
            <label htmlFor="media-search">Search media</label>
            <div className="collection-search">
              <Search aria-hidden="true" />
              <Input
                id="media-search"
                type="search"
                placeholder="Files and titles"
                value={draft}
                disabled={busy}
                onChange={(event) => setDraft(event.target.value)}
              />
            </div>
          </div>
          <MediaChoice
            id="media-filter"
            label="Filter"
            value={filter}
            options={filters}
            disabled={busy}
            onChange={(value) => update({ mediaFilter: value, mediaPage: 1 })}
          />
          <MediaChoice
            id="media-sort"
            label="Sort"
            value={sort}
            options={[
              { value: "newest", label: "Recently added" },
              { value: "name", label: "Title" },
            ]}
            disabled={busy}
            onChange={(value) => update({ mediaSort: value, mediaPage: 1 })}
          />
          <div className="media-control-actions">
            <IconButton label="Search" type="submit" variant="neutral" disabled={busy}><Search aria-hidden="true" /></IconButton>
            {(!!draft || filtered || sort !== "newest") && <ClearFiltersButton
              variant="neutral" disabled={busy} label="Clear search and filters"
              onClick={() => {
                setDraft("");
                update({ mediaQ: null, mediaFilter: null, mediaSort: null, mediaPage: 1 });
              }}
            />}
          </div>
        </form>
        {filtered && (
          <div className="media-applied sr-only">
            <p>
              {mediaFilterDescription(q, filter === "all" ? null : filters.find((item) => item.value === filter)?.label ?? null)}
            </p>
          </div>
        )}
        {error ? (
          <div className="media-state" role="alert">
            <EmptyStateIllustration kind="offline" />
            <h2>We couldn't show your media</h2>
            {error.message && <p className="form-error">{error.message}</p>}
            <Button onClick={() => setRetry((v) => v + 1)}>Retry loading</Button>
          </div>
        ) : !result ? (
          <div
            className="collection-skeleton"
            role="status"
            aria-label="Loading Project media"
          >
            <div />
            <div />
            <div />
          </div>
        ) : (
          <>
            {!trueEmpty && (
              <h2 ref={heading} tabIndex={-1} id="media-results-heading" className="sr-only">
                {result.totalAll} asset{result.totalAll === 1 ? "" : "s"} in this
                Project
              </h2>
            )}
            {!trueEmpty && (
              <p role="status" className={(loading || stale) && result.totalAll > 0 ? undefined : "sr-only"}>
                {loading || stale ? "Updating media… Last confirmed: " : ""}
                {result.total} matching asset{result.total === 1 ? "" : "s"} ·{" "}
                {result.items.length} on this page
              </p>
            )}
            {!result.items.length ? (
              <div
                className={
                  trueEmpty ? "media-state media-true-empty" : "media-state"
                }
              >
                <div className="media-empty-art">
                  <EmptyStateIllustration kind="media" />
                </div>
                <div className="media-empty-copy">
                  <h2
                    ref={trueEmpty ? heading : undefined}
                    tabIndex={trueEmpty ? -1 : undefined}
                    id={trueEmpty ? "media-results-heading" : undefined}
                  >
                    {filtered && !trueEmpty
                      ? "No matching media"
                      : "No media yet"}
                  </h2>
                  <p>
                    {filtered && !trueEmpty
                      ? "Change the search or filters to find your saved media."
                      : "Upload images or save a capture to start your library."}
                  </p>
                  {!trueEmpty && !filtered && (
                    <Button
                      disabled={busy || !!authorityError}
                      onClick={(event) => {
                        trigger.current = event.currentTarget;
                        setUploadOpen(true);
                      }}
                    >
                      <Upload aria-hidden="true" />
                      Upload files
                    </Button>
                  )}
                </div>
              </div>
            ) : (
              <VirtualList
                items={result.items}
                columns={columns}
                getKey={(asset) => asset.id}
                total={result.total}
                offset={(result.page - 1) * result.pageSize}
                label="Media assets"
                resetKey={`${confirmedQuery}:${result.page}`}
                renderItem={(asset) => (
                  <MediaCard
                    asset={asset}
                    path={path}
                    disabled={busy || !!authorityError || loading || stale}
                    onOpen={(button) => {
                      trigger.current = button;
                      update({ mediaAsset: asset.id });
                    }}
                    checkAuthority={checkAuthority}
                  />
                )}
              />
            )}
            <CollectionPagination
              total={result.total}
              page={result.page}
              pageSize={result.pageSize}
              disabled={busy || !!authorityError || loading || stale}
              onPage={(value) => {
                focusPage.current = true;
                update({ mediaPage: value });
              }}
              onPageSize={(value) => {
                focusPage.current = true;
                update({ mediaPageSize: value, mediaPage: 1 });
              }}
            />
          </>
        )}
      </div>
      {uploadOpen && result && (
        <MediaUploads
          projectId={project.id}
          projectName={project.name}
          maxFileBytes={result.maxFileBytes}
          authorityError={authorityError}
          onClose={() => {
            setBlocking(false);
            setUploadOpen(false);
          }}
          onBusy={setBlocking}
          onSaved={saved}
          checkAuthority={checkAuthority}
          finalFocus={returnFocus}
        />
      )}
      {selected && !uploadOpen && (
        <MediaDetail
          key={selected}
          projectId={project.id}
          assetId={selected}
          projectRole={project.role}
          authorityError={authorityError}
          onClose={() => update({ mediaAsset: null })}
          onOpenSource={(id) => update({ mediaAsset: id })}
          onBusy={setBlocking}
          onSaved={saved}
          onUnavailable={missing}
          checkAuthority={checkAuthority}
          finalFocus={returnFocus}
        />
      )}
    </section>
  );
}
function MediaChoice({
  id,
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <div className="media-choice">
      <label htmlFor={id}>{label}</label>
      <Select
        value={value}
        items={options}
        disabled={disabled}
        onValueChange={(value) => {
          if (value) onChange(value);
        }}
      >
        <SelectTrigger id={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
function MediaCard({
  asset,
  path,
  disabled,
  onOpen,
  checkAuthority,
}: {
  asset: MediaAsset;
  path: string;
  disabled: boolean;
  onOpen: (button: HTMLButtonElement) => void;
  checkAuthority: () => Promise<boolean>;
}) {
  const name = asset.title || asset.filename;
  return (
    <article className="media-card media-gallery-card">
      {/* One stretched action opens the card; preview recovery remains a separate action above it. */}
      <button className="media-gallery-open" type="button" aria-label={name} title={name}
        disabled={disabled} onClick={event => onOpen(event.currentTarget)} />
      <MediaThumbnailPreview key={`${path}/${asset.id}`} src={`${path}/${asset.id}/thumbnail`}
        name={name} disabled={disabled} checkAuthority={checkAuthority} />
      <h3 className="media-gallery-title" title={name}>{name}</h3>
      <p className="media-gallery-meta">{asset.width} × {asset.height} px · {mediaBytes(asset.byteSize)}</p>
    </article>
  );
}
