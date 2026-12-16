import { projectRoleLabel } from "@ossie/shared";
import { useEffect, useRef, useState } from "react";
import { Check, Search, RefreshCw } from "lucide-react";
import { ClearFiltersButton } from "@ossie/ui/components/clear-filters-button";
import { IconButton } from "@ossie/ui/components/icon-button";
import { Button } from "@ossie/ui/components/button";
import { Input } from "@ossie/ui/components/input";
import { Field } from "@ossie/ui/components/field";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@ossie/ui/components/dialog";
import { CollectionPagination } from "@ossie/ui/components/collection-pagination";
import { VirtualList } from "@ossie/ui/components/virtual-list";
import { EmptyStateIllustration } from "@ossie/ui/components/empty-state-illustration";
import { DestinationBadge } from "./DestinationBadge";
import { request } from "./runtime-client";
import {
  connectionError,
  connectionStatus,
  type CollectionPage,
  type ConnectionState,
  type Organization,
  type Project,
} from "./extension-types";

type Props = {
  kind: "organization" | "project";
  state: ConnectionState;
  busy: boolean;
  mutationError: string;
  onSelect: (organizationId: string, projectId: string | null) => Promise<void>;
  onAuthorityLost: () => void;
  onOpenWorkspace: () => void;
  onClose: () => void;
  finalFocus: () => HTMLElement | null;
};
type Item = Organization | Project;
export function DestinationPicker({
  kind,
  state,
  busy,
  mutationError,
  onSelect,
  onAuthorityLost,
  onOpenWorkspace,
  onClose,
  finalFocus,
}: Props) {
  const [draft, setDraft] = useState("");
  const [composing, setComposing] = useState(false);
  const composition = useRef(false);
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [result, setResult] = useState<CollectionPage<Item> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const heading = useRef<HTMLParagraphElement>(null);
  const focusPage = useRef(false);
  const sequence = useRef(0);
  const scope = `${state.instance?.id}:${state.user?.id}:${state.organization?.id}:${kind}`;
  useEffect(() => {
    if (composing) return;
    const timer = window.setTimeout(() => {
      if (composition.current) return;
      setQ(draft);
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [draft, composing]);
  useEffect(() => {
    const read = ++sequence.current;
    let active = true;
    setLoading(true);
    setError("");
    void request<CollectionPage<Item>>(
      kind === "organization" ? "organizations" : "projects",
      {
        q,
        page,
        pageSize,
        ...(kind === "project"
          ? { organizationId: state.organization?.id }
          : {}),
      },
    )
      .then((value) => {
        if (!active || read !== sequence.current) return;
        setResult(value);
        if (focusPage.current) {
          focusPage.current = false;
          heading.current?.focus();
          heading.current?.scrollIntoView({ block: "nearest" });
        }
      })
      .catch((reason) => {
        if (!active || read !== sequence.current) return;
        if ([401, 403, 404].includes(connectionStatus(reason) ?? 0)) {
          setResult(null);
          onAuthorityLost();
        } else setError(connectionError(reason));
      })
      .finally(() => {
        if (active && read === sequence.current) setLoading(false);
      });
    return () => {
      active = false;
      sequence.current++;
    };
  }, [scope, q, page, pageSize, retry]);
  const selected =
    kind === "organization" ? state.organization?.id : state.project?.id;
  const noun = kind === "organization" ? "Organization" : "Project";
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent
        className="extension-dialog destination-picker"
        showCloseButton={!busy}
        finalFocus={finalFocus}
      >
        <DialogTitle>
          <DestinationBadge kind={kind} />
          {noun}s
        </DialogTitle>
        <DialogDescription className="sr-only">
          {state.instance?.label}
          {kind === "project" ? ` · ${state.organization?.name}` : ""}. Only
          your authorized destinations on this instance are shown.
        </DialogDescription>
        {kind === "project" && <p className="destination-parent">{state.organization?.name}</p>}
        <Field id="destination-search" label={`Search ${noun}s`}>
          <div className="extension-search-row"><div className="extension-search">
            <Search aria-hidden="true" />
            <Input
              id="destination-search"
              type="text" role="searchbox" inputMode="search"
              value={draft}
              disabled={busy}
              onChange={(event) => setDraft(event.target.value)}
              onCompositionStart={() => {
                composition.current = true;
                setComposing(true);
              }}
              onCompositionEnd={(event) => {
                composition.current = false;
                setComposing(false);
                setDraft(event.currentTarget.value);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !composition.current &&
                  !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229) {
                  event.preventDefault();
                  setQ(draft);
                  setPage(1);
                }
              }}
            />
          </div>
        {(draft || q) && (
            <ClearFiltersButton label="Clear search"
              variant="neutral"
              disabled={busy || composing}
              onClick={() => {
                setDraft("");
                setQ("");
                setPage(1);
                document.getElementById("destination-search")?.focus();
              }}
            />
        )}
          </div>
        </Field>
        {mutationError && (
          <p className="field-error" role="alert">
            {mutationError}
          </p>
        )}
        {error ? (
          <div className="extension-status" data-state="error" role="alert">
            <p>{error}</p>
            <IconButton label="Retry loading"
              disabled={busy}
              onClick={() => setRetry((value) => value + 1)}
            >
              <RefreshCw aria-hidden="true" />
            </IconButton>
          </div>
        ) : !result ? (
          <div
            className="extension-skeleton"
            role="status"
            aria-label={`Loading ${noun}s`}
          >
            <div />
            <div />
          </div>
        ) : (
          <>
            <p ref={heading} tabIndex={-1} role="status" className={loading ? undefined : "sr-only"}>
              {loading ? "Updating… Last confirmed: " : ""}
              {result.total} {noun}
              {result.total === 1 ? "" : "s"}
              {q ? " matching this search" : " available"}
            </p>
            {!result.items.length ? (
              <div className="extension-empty">
                <EmptyStateIllustration kind="projects" />
                <h2>{q ? `No ${noun}s match` : `No ${noun} available`}</h2>
                <p>
                  {q
                    ? "Try a different search."
                    : kind === "project"
                      ? "Ask a Project Owner or Project Admin to add you, or open the portal to create a Project."
                      : "Create or join an Organization in this instance's portal."}
                </p>
                {!q && <Button variant="neutral" onClick={onOpenWorkspace}>Open Ossie workspace</Button>}
              </div>
            ) : (
              <VirtualList
                items={result.items}
                getKey={(item) => item.id}
                total={result.total}
                offset={(result.page - 1) * result.pageSize}
                resetKey={`${scope}:${q}:${result.page}:${result.pageSize}`}
                label={`${noun} destinations`}
                renderItem={(item) => (
                  <Button
                    className="extension-choice"
                    variant="neutral"
                    disabled={busy || loading}
                    aria-pressed={selected === item.id}
                    onClick={() => {
                      if (selected === item.id) return onClose();
                      void onSelect(
                        kind === "organization"
                          ? item.id
                          : state.organization!.id,
                        kind === "project" ? item.id : null,
                      );
                    }}
                  >
                    <DestinationBadge kind={kind} name={item.name} />
                    <span className="destination-name">
                      {item.name}
                      <small>
                        {kind === "organization" && item.role === "member"
                          ? "Organization Member"
                          : projectRoleLabel(item.role)}
                      </small>
                    </span>
                    {selected === item.id ? (
                      <Check aria-label="Selected" />
                    ) : null}
                  </Button>
                )}
              />
            )}
            {result.total > result.pageSize && (
              <CollectionPagination compact
                total={result.total}
                page={result.page}
                pageSize={result.pageSize}
                disabled={busy || loading}
                onPage={(value) => {
                  focusPage.current = true;
                  setPage(value);
                }}
                onPageSize={(value) => {
                  focusPage.current = true;
                  setPageSize(value);
                  setPage(1);
                }}
              />
            )}
          </>
        )}

      </DialogContent>
    </Dialog>
  );
}
