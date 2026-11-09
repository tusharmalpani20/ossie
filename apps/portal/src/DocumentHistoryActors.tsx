import { IconButton } from "@ossie/ui/components/icon-button";
import { BackActionIcon } from "@ossie/ui/components/ossie-action-icons";
import "./document-option-dialog.css";
import { useEffect, useRef, useState } from "react";
import { Button } from "@ossie/ui/components/button";
import { Input } from "@ossie/ui/components/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ossie/ui/components/dialog";
import { VirtualList } from "@ossie/ui/components/virtual-list";
import { CollectionPagination } from "@ossie/ui/components/collection-pagination";
import { api } from "./api";
import { contentError } from "./content-types";
import type {
  DocumentHistoryActor,
  DocumentHistoryActors as ActorsPage,
} from "./document-history-types";

export function DocumentHistoryActors({
  contentId,
  onChoose,
  onClose,
  onFailure,
  contentKind = "document",
}: {
  contentId: string;
  onChoose: (actor: DocumentHistoryActor | null) => void;
  onClose: () => void;
  onFailure: (failure: unknown) => Promise<boolean>;
  contentKind?: "document" | "demo";
}) {
  const [q, setQ] = useState(""),
    [applied, setApplied] = useState(""),
    [page, setPage] = useState(1),
    [pageSize, setPageSize] = useState(25),
    [retry, setRetry] = useState(0);
  const [result, setResult] = useState<ActorsPage | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const alive = useRef(false),
    reads = useRef(0),
    focus = useRef(false),
    heading = useRef<HTMLHeadingElement>(null);
  const failure = useRef(onFailure);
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
    void api<ActorsPage>(
      `/api/contents/${encodeURIComponent(contentId)}/history/actors?${new URLSearchParams({ q: applied, page: String(page), pageSize: String(pageSize) })}`,
    )
      .then((value) => {
        if (!alive.current || sequence !== reads.current) return;
        setResult(value);
        if (focus.current) {
          focus.current = false;
          heading.current?.focus();
          heading.current?.scrollIntoView({ block: "nearest" });
        }
      })
      .catch(async (reason) => {
        if (!alive.current || sequence !== reads.current) return;
        if (await failure.current(reason)) return;
        if (alive.current && sequence === reads.current)
          setError(contentError(reason));
      })
      .finally(() => {
        if (alive.current && sequence === reads.current) setLoading(false);
      });
    return () => {
      alive.current = false;
      reads.current++;
    };
  }, [contentId, applied, page, pageSize, retry]);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="document-history-actors document-option-dialog">
        <header className="document-option-header">
        <DialogTitle>Filter by actor</DialogTitle>
        <DialogDescription>
          People named in this {contentKind === "demo" ? "Demo" : "Document"}’s saved changes, including former
          collaborators.
        </DialogDescription>
        </header>
        <div className="document-option-body">
        <label htmlFor="history-actor-search">Search actors</label>
        <Input
          id="history-actor-search"
          value={q}
          onChange={(event) => setQ(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              setApplied(q.trim());
              setPage(1);
            }
          }}
        />
        <Button variant="neutral" onClick={() => onChoose(null)}>
          Anyone
        </Button>
        <h3 ref={heading} tabIndex={-1}>
          Actor results
        </h3>
        <p role="status">
          {loading
            ? "Loading actors…"
            : error
              ? "Actor count unavailable"
              : result
                ? `${result.total} matching actor${result.total === 1 ? "" : "s"}`
                : "Actor count unavailable"}
        </p>
        {error && (
          <div className="form-error" role="alert">
            {error}
            <Button
              variant="neutral"
              onClick={() => setRetry((value) => value + 1)}
            >
              Retry actors
            </Button>
          </div>
        )}
        {result && (loading || error) && (
          <p className="content-meta">Last confirmed actors are shown below.</p>
        )}
        {loading && !result ? (
          <div className="content-skeleton" />
        ) : result?.items.length ? (
          <VirtualList
            items={result.items}
            getKey={(actor) => actor.id}
            resetKey={`${applied}:${result.page}:${pageSize}`}
            label="Historical actors"
            total={result.total}
            offset={(result.page - 1) * result.pageSize}
            renderItem={(actor) => (
              <button
                className="document-history-actor"
                disabled={loading}
                onClick={() => onChoose(actor)}
              >
                <strong>{actor.name}</strong>
                <small>
                  {actor.count} saved change{actor.count === 1 ? "" : "s"}
                </small>
              </button>
            )}
          />
        ) : (
          !loading && !error && <p>No actors match this search.</p>
        )}
        {result && result.total > 0 && (
          <CollectionPagination
            total={result.total}
            page={result.page}
            pageSize={result.pageSize}
            disabled={loading}
            onPage={(value) => {
              focus.current = true;
              setPage(value);
            }}
            onPageSize={(value) => {
              focus.current = true;
              setPageSize(value);
              setPage(1);
            }}
          />
        )}
        </div>
        <footer className="document-option-footer"><IconButton label="Close actor filter" variant="neutral" onClick={onClose}><BackActionIcon /></IconButton></footer>
      </DialogContent>
    </Dialog>
  );
}
