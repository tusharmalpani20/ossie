import { ClearFiltersButton } from "@ossie/ui/components/clear-filters-button";
import { useEffect, useRef, useState } from "react";
import { Button } from "@ossie/ui/components/button";
import { Input } from "@ossie/ui/components/input";
import { VirtualList } from "@ossie/ui/components/virtual-list";
import { CollectionPagination } from "@ossie/ui/components/collection-pagination";
import { api, ApiError } from "./api";
import {
  organizationMemberError,
  type OwnedProject,
} from "./organization-members-types";

type OwnedProjectPage = {
  items: OwnedProject[];
  total: number;
  page: number;
  pageSize: number;
};

/** Ownership has no product cap; fetching and rendering both stay bounded. */
export function OrganizationOwnedProjects({
  path,
  initialItems,
  initialTotal,
  disabled,
  onOpenProject,
  onAccessError,
}: {
  path: string;
  initialItems: OwnedProject[];
  initialTotal: number;
  disabled: boolean;
  onOpenProject: (id: string) => void;
  onAccessError: () => void;
}) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [result, setResult] = useState<OwnedProjectPage | null>({
    items: initialItems,
    total: initialTotal,
    page: 1,
    pageSize: 25,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const accessCallback = useRef(onAccessError);
  accessCallback.current = onAccessError;
  const focusResults = useRef(false);
  useEffect(() => {
    if (query === search || disabled) return;
    const timer = window.setTimeout(() => {
      setQuery(search);
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query, search, disabled]);
  useEffect(() => {
    if (disabled) return;
    let active = true;
    setLoading(true);
    setError("");
    api<OwnedProjectPage>(
      `${path}?${new URLSearchParams({ q: query, page: String(page), pageSize: String(pageSize) })}`,
    )
      .then((next) => {
        if (!active) return;
        setResult(next);
        if (next.page !== page) setPage(next.page);
        if (focusResults.current) {
          focusResults.current = false;
          requestAnimationFrame(() =>
            document.getElementById("owned-project-results")?.focus(),
          );
        }
      })
      .catch((failure) => {
        if (!active) return;
        setResult(null);
        setError(organizationMemberError(failure));
        if (
          failure instanceof ApiError &&
          [401, 403, 404].includes(failure.status)
        )
          accessCallback.current();
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    path,
    query,
    page,
    pageSize,
    retry,
    disabled,
    initialItems,
    initialTotal,
  ]);
  return (
    <div className="org-owned-project-list">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setQuery(search);
          setPage(1);
        }}
      >
        <label htmlFor="owned-project-search">Search owned Projects</label>
        <div>
          <Input
            id="owned-project-search"
            type="search"
            placeholder="Project name or slug"
            value={search}
            disabled={disabled}
            onChange={(event) => setSearch(event.target.value)}
          />
          <Button variant="neutral" type="submit" disabled={disabled}>
            Search
          </Button>
        </div>
        {(query || search) && (
          <ClearFiltersButton
            variant="neutral"
            type="button"
            disabled={disabled}
            onClick={() => {
              setSearch("");
              setQuery("");
              setPage(1);
            }}
           label="Clear search" />
        )}
      </form>
      {error ? (
        <div className="ossie-alert" role="alert">
          {error}
          <Button
            variant="neutral"
            disabled={disabled}
            onClick={() => setRetry((value) => value + 1)}
          >
            Retry owned Projects
          </Button>
        </div>
      ) : !result ? (
        <p role="status">Loading owned Projects…</p>
      ) : (
        <>
          <p id="owned-project-results" tabIndex={-1} role="status">
            {loading
              ? "Updating owned Projects…"
              : `${result.total} matching owned Project${result.total === 1 ? "" : "s"}${query ? ` for “${query}”` : ""}`}
          </p>
          {result.total === 0 ? (
            <p>
              No matching owned Projects. Clear the search or refresh the member
              details.
            </p>
          ) : (
            <VirtualList
              items={result.items}
              getKey={(project) => project.id}
              label="Owned Projects requiring ownership transfer"
              total={result.total}
              offset={(result.page - 1) * result.pageSize}
              resetKey={`${query}:${result.page}:${result.pageSize}`}
              renderItem={(project) => (
                <Button
                  className="org-owned-project-row"
                  variant="neutral"
                  disabled={disabled || loading}
                  onClick={() => onOpenProject(project.id)}
                >
                  {project.deletedAt
                    ? `Restore ${project.name} before transferring ownership`
                    : `Transfer ownership of ${project.name}`}
                </Button>
              )}
            />
          )}
          <CollectionPagination
            total={result.total}
            page={result.page}
            pageSize={result.pageSize}
            disabled={disabled || loading}
            onPage={(next) => {
              focusResults.current = true;
              setPage(next);
            }}
            onPageSize={(next) => {
              focusResults.current = true;
              setPageSize(next);
              setPage(1);
            }}
          />
        </>
      )}
    </div>
  );
}
