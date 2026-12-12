import { ClearFiltersButton } from "@ossie/ui/components/clear-filters-button";
import { collectionReadError } from "./collection-read-error";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check, Search } from "lucide-react";
import { Button } from "@ossie/ui/components/button";
import { IconButton } from "@ossie/ui/components/icon-button";
import { Field } from "@ossie/ui/components/field";
import { Input } from "@ossie/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@ossie/ui/components/select";
import { VirtualList } from "@ossie/ui/components/virtual-list";
import { CollectionPagination } from "@ossie/ui/components/collection-pagination";
import { EmptyStateIllustration } from "@ossie/ui/components/empty-state-illustration";
import { api, ApiError } from "./api";
import {
  mediaBytes,
  mediaError,
  mediaOrigin,
  type MediaAsset,
  type MediaPage,
} from "./media-types";

/** A bounded candidate list; selection belongs to its enclosing screenshot review. */
export function ProjectMediaPicker({
  projectId,
  mode = "image",
  currentAssetId,
  selected,
  selectionOrder,
  onChoose,
  onFailure,
  targetName = "Step",
  disabled = false,
  refreshKey,
  onMetadata,
  fillGallery = true,
}: {
  projectId: string;
  mode?: "image" | "gif";
  currentAssetId: string | null;
  selected: MediaAsset | null;
  selectionOrder?: ReadonlyMap<string, number>;
  onChoose: (asset: MediaAsset) => void;
  onFailure: (reason: unknown) => Promise<boolean>;
  targetName?: "Step" | "Screen" | "Cover";
  disabled?: boolean;
  refreshKey?: number;
  /** Fill an explicitly bounded panel; intrinsic dialog bodies keep their own list height. */
  fillGallery?: boolean;
  onMetadata?: (metadata: { projectId: string; maxFileBytes: number } | null) => void;
}) {
  const gallery = targetName === 'Screen', compact = gallery || targetName === 'Cover';
  const container = useRef<HTMLElement>(null), [columns, setColumns] = useState(1);
  useLayoutEffect(() => {
    const node = container.current;
    if (!gallery || !node) return;
    const resize = () => { const width = node.clientWidth; setColumns(width >= 720 ? 3 : width >= 440 ? 2 : 1); };
    resize(); const observer = new ResizeObserver(resize); observer.observe(node);
    return () => observer.disconnect();
  }, [gallery]);
  const [q, setQ] = useState(""),
    [applied, setApplied] = useState(""),
    [filter, setFilter] = useState("all"),
    [sort, setSort] = useState("newest"),
    [page, setPage] = useState(1),
    [pageSize, setPageSize] = useState(25),
    [retry, setRetry] = useState(0);
  const [result, setResult] = useState<MediaPage | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const reads = useRef(0),
    alive = useRef(false),
    heading = useRef<HTMLHeadingElement>(null),
    pageFocus = useRef(false),
    failure = useRef(onFailure);
  const metadata = useRef(onMetadata);
  metadata.current = onMetadata;
  failure.current = onFailure;
  useEffect(() => {
    const timer = setTimeout(() => {
      setApplied(q.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [q]);
  useEffect(() => {
    alive.current = true;
    const sequence = ++reads.current;
    setLoading(true);
    setError("");
    metadata.current?.(null);
    void api<MediaPage>(
      `/api/projects/${encodeURIComponent(projectId)}/media?${new URLSearchParams({ q: applied, filter, sort, page: String(page), pageSize: String(pageSize), ...(mode === "gif" ? { mime: "image/gif" } : {}) })}`,
    )
      .then((value) => {
        if (!alive.current || sequence !== reads.current) return;
        setResult(value);
        metadata.current?.(Number.isSafeInteger(value.maxFileBytes) && value.maxFileBytes > 0
          ? { projectId, maxFileBytes: value.maxFileBytes }
          : null);
        if (!alive.current || sequence !== reads.current) return;
        if (pageFocus.current) {
          pageFocus.current = false;
          heading.current?.focus();
          heading.current?.scrollIntoView({ block: "nearest" });
        }
      })
      .catch(async (reason) => {
        if (!alive.current || sequence !== reads.current) return;
        const accessFailure = reason instanceof ApiError && [401, 403, 404, 410].includes(reason.status);
        try {
          if (await failure.current(reason)) return;
        } catch (authorityFailure) {
          reason = authorityFailure;
        }
        if (alive.current && sequence === reads.current)
          setError(accessFailure ? mediaError(reason) : collectionReadError(reason, "Project media"));
      })
      .finally(() => {
        if (alive.current && sequence === reads.current) setLoading(false);
      });
    return () => {
      alive.current = false;
      reads.current++;
    };
  }, [projectId, mode, applied, filter, sort, page, pageSize, retry, refreshKey]);
  const updating = loading || q.trim() !== applied;
  const hasFilters = !!q.trim() || filter !== 'all' || sort !== 'newest';
  function clearFilters() { setQ(''); setApplied(''); setFilter('all'); setSort('newest'); setPage(1); }
  const options = [
    { value: "all", label: "All media" },
    { value: "screenshots", label: "Screenshots" },
    { value: "images", label: "Images & GIFs" },
    { value: "unused", label: "Unused" },
  ];
  const sorts = [
    { value: "newest", label: "Recently added" },
    { value: "name", label: "Name" },
  ];
  return (
    <section ref={container} className={`replacement-picker${compact ? ' replacement-picker-compact' : ''}${gallery ? ' replacement-picker-gallery' : ''}${targetName === 'Cover' ? ' replacement-picker-cover' : ''}`}>
      <div className="replacement-picker-toolbar">
      <div className="replacement-picker-search">
      <label htmlFor="replacement-media-search">{targetName === 'Cover' ? 'Search images' : mode === "gif" ? "Search Project GIFs" : "Search Project media"}</label>
      <div className="collection-search">
        <Search aria-hidden="true" />
        <Input
          id="replacement-media-search"
          value={q}
          onChange={(event) => setQ(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              setApplied(q.trim());
              setPage(1);
            }
          }}
        />
      </div>
      </div>
      <div className="replacement-picker-options">
        {mode !== "gif" && <Field id="replacement-media-filter" label="Media type">
          <Select
            items={options}
            value={filter}
            onValueChange={(value) => {
              setFilter(value ?? "all");
              setPage(1);
            }}
          >
            <SelectTrigger id="replacement-media-filter">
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
        </Field>}
        <Field id="replacement-media-sort" label="Sort">
          <Select
            items={sorts}
            value={sort}
            onValueChange={(value) => {
              setSort(value ?? "newest");
              setPage(1);
            }}
          >
            <SelectTrigger id="replacement-media-sort">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {sorts.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>
      {compact && <div className="replacement-picker-toolbar-actions">
        <IconButton label="Search images" variant="neutral" onClick={() => { setApplied(q.trim()); setPage(1); }}><Search aria-hidden="true" /></IconButton>
        {hasFilters && <ClearFiltersButton variant="neutral" label="Clear search and filters" onClick={clearFilters} />}
      </div>}
      </div>
      {!compact && (applied || filter !== "all") && (
        <div className="replacement-actions">
          <p>
            Search {applied ? `“${applied}” · ` : ""}
            {mode === "gif" ? "GIFs" : options.find((option) => option.value === filter)?.label}
          </p>
          <ClearFiltersButton
            variant="neutral"
            onClick={() => {
              setQ("");
              setFilter("all");
              setPage(1);
            }}
           label="Clear search and filters" />
        </div>
      )}
      {error ? (
        <div role="alert">
          <p>{error}</p>
          <Button onClick={() => setRetry((value) => value + 1)}>
            Retry loading media
          </Button>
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
          <h3 ref={heading} tabIndex={-1} className={compact ? 'sr-only' : undefined}>
            {mode === "gif" ? "Project GIFs" : "Project media"} · {result.totalAll} {mode === "gif" ? "GIF" : "asset"}
            {result.totalAll === 1 ? "" : "s"}
          </h3>
          <p role="status" className={compact ? 'sr-only' : undefined}>
            {updating ? "Updating · Last confirmed: " : ""}
            {result.total} matching ·{" "}
            {result.total ? (result.page - 1) * result.pageSize + 1 : 0}–
            {Math.min(result.page * result.pageSize, result.total)} · Page{" "}
            {result.page}
          </p>
          {!result.items.length ? (
            <div className="replacement-empty">
              <EmptyStateIllustration kind="media" />
              <h3>
                {result.totalAll
                  ? mode === "gif" ? "No GIFs match this search" : "No media matches this search"
                  : mode === "gif" ? "No Project GIFs yet" : "No Project media yet"}
              </h3>
              <p>
                {result.totalAll
                  ? mode === "gif" ? "Change the search to find another GIF." : "Change the search or filters to find another screenshot."
                  : mode === "gif" ? "Upload a GIF through the Project Media Library, then return to this position." : `Upload an image through the Project Media Library, then return to this ${targetName}.`}
              </p>
            </div>
          ) : (
            <VirtualList
              items={result.items}
              columns={gallery ? columns : 1}
              fill={gallery && fillGallery}
              getKey={(asset) => asset.id}
              label={mode === "gif" ? "Project GIF candidates" : "Replacement media candidates"}
              total={result.total}
              offset={(result.page - 1) * result.pageSize}
              resetKey={`${mode}:${applied}:${filter}:${sort}:${result.page}:${result.pageSize}`}
              renderItem={(asset) => {
                const order = selectionOrder?.get(asset.id);
                const chosen = selectionOrder ? order !== undefined : selected?.id === asset.id;
                return (
                  <Button
                    className="replacement-media-row"
                    title={gallery ? asset.title : undefined}
                    variant="neutral"
                    disabled={disabled || updating || asset.id === currentAssetId}
                    aria-pressed={chosen}
                    onClick={() => onChoose(asset)}
                  >
                    <PickerThumbnail key={asset.id} projectId={projectId} assetId={asset.id} />
                    {gallery && chosen && <span className="replacement-selected-mark" aria-hidden="true">{order ?? <Check />}</span>}
                    <span>
                      <strong>{asset.title}</strong>
                      <span>
                        {asset.width} × {asset.height}
                        {targetName !== 'Cover' && <> · {mediaBytes(asset.byteSize)} · {mediaOrigin(asset.sourceType)}</>}
                      </span>
                      <span className={gallery || targetName === 'Cover' && asset.id !== currentAssetId && selected?.id !== asset.id ? 'sr-only' : undefined}>
                        {asset.id === currentAssetId
                          ? `${targetName === "Cover" ? "Current cover image" : "Current screenshot"} · Choose a different image`
                          : chosen
                            ? order ? `Selected ${order} of ${selectionOrder?.size}. Click to remove.` : "Selected"
                            : mode === "gif" ? "Choose this GIF" : "Choose this image"}
                      </span>
                    </span>
                  </Button>
                );
              }}
            />
          )}
          {result.total > 0 && (
            <CollectionPagination
              total={result.total}
              page={result.page}
              pageSize={result.pageSize}
              disabled={updating}
              onPage={(value) => {
                pageFocus.current = true;
                setPage(value);
              }}
              onPageSize={(value) => {
                pageFocus.current = true;
                setPageSize(value);
                setPage(1);
              }}
            />
          )}
        </>
      )}
    </section>
  );
}

/** The candidate is already a Button: recovery guidance avoids a nested action. */
function PickerThumbnail({ projectId, assetId }: { projectId: string; assetId: string }) {
  const [failed, setFailed] = useState(false);
  return failed ? <span className="replacement-preview-unavailable">Preview unavailable. Reload this page to retry the preview.</span>
    : <img src={`/api/projects/${encodeURIComponent(projectId)}/media/${encodeURIComponent(assetId)}/thumbnail`}
      alt="" onError={() => setFailed(true)} />;
}
