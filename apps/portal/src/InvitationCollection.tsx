import { useEffect, useRef } from "react";
import { Search } from "lucide-react";
import { Button } from "@ossie/ui/components/button";
import { Input } from "@ossie/ui/components/input";
import { Field } from "@ossie/ui/components/field";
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
import {
  invitationDate,
  invitationRole,
  type Invitation,
  type InvitationPage,
} from "./invitation-types";

type Props = {
  result: InvitationPage | null;
  loading: boolean;
  stale: boolean;
  error: string;
  busy: boolean;
  unknown: boolean;
  q: string;
  draft: string;
  filterRole: string;
  status: string;
  sort: string;
  query: string;
  focusVersion: number;
  onDraft: (value: string) => void;
  onRetry: () => void;
  updateQuery: (
    values: Record<string, string | number | null>,
    replace?: boolean,
  ) => void;
  onPage: (page: number) => void;
  onPageSize: (size: number) => void;
  openRevoke: (row: Invitation, trigger: HTMLButtonElement) => void;
};
export function InvitationCollection({
  result,
  loading,
  stale,
  error,
  busy,
  unknown,
  q,
  draft,
  filterRole,
  status,
  sort,
  query,
  focusVersion,
  onDraft,
  onRetry,
  updateQuery,
  onPage,
  onPageSize,
  openRevoke,
}: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  const filtered = !!q || filterRole !== "all" || status !== "all";
  useEffect(() => {
    if (!focusVersion) return;
    const frame = requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: "start" });
    });
    return () => cancelAnimationFrame(frame);
  }, [focusVersion]);
  return (
    <section
      className="invitation-card"
      aria-label="Invitation collection"
      aria-busy={loading}
    >
      <h2
        id="invitation-results-heading"
        ref={heading}
        tabIndex={-1}
        className="invitation-results-heading invitation-section-heading"
      >
        {result
          ? `${result.totalAll} invitation${result.totalAll === 1 ? "" : "s"}`
          : "Invitations"}
      </h2>
      <div className="invitation-filters">
        <Field id="invitation-search" label="Search invitations">
          <div className="invitation-search-input">
            <Search aria-hidden="true" />
            <Input
              id="invitation-search"
              type="search"
              placeholder="Invitation ID or creator name/email"
              value={draft}
              disabled={busy || unknown}
              onChange={(event) => onDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  updateQuery({ invitationsQ: draft, invitationsPage: 1 });
                }
              }}
            />
          </div>
        </Field>
        <InvitationChoice
          id="invitation-role-filter"
          label="Role"
          value={filterRole}
          disabled={busy || unknown}
          choices={[
            ["all", "Any role"],
            ["admin", "Admin"],
            ["member", "Member"],
          ]}
          onChange={(value) =>
            updateQuery({ invitationsRole: value, invitationsPage: 1 })
          }
        />
        <InvitationChoice
          id="invitation-status-filter"
          label="Status"
          value={status}
          disabled={busy || unknown}
          choices={[
            ["all", "Any status"],
            ["ready", "Ready"],
            ["used", "Used"],
            ["expired", "Expired"],
            ["revoked", "Revoked"],
          ]}
          onChange={(value) =>
            updateQuery({ invitationsStatus: value, invitationsPage: 1 })
          }
        />
        <InvitationChoice
          id="invitation-sort"
          label="Sort"
          value={sort}
          disabled={busy || unknown}
          choices={[
            ["newest", "Newest created"],
            ["oldest", "Oldest created"],
          ]}
          onChange={(value) =>
            updateQuery({ invitationsSort: value, invitationsPage: 1 })
          }
        />
      </div>
      {filtered && (
        <div className="invitation-applied">
          <p>
            Applied filters: {q && <>search “{q}” · </>}
            {filterRole === "all"
              ? "Any role"
              : invitationRole(filterRole)} ·{" "}
            {status === "all" ? "Any status" : status}
          </p>
          <Button
            variant="neutral"
            disabled={busy || unknown}
            onClick={() => {
              onDraft("");
              updateQuery({
                invitationsQ: null,
                invitationsRole: null,
                invitationsStatus: null,
                invitationsPage: 1,
              });
            }}
          >
            Clear search and filters
          </Button>
        </div>
      )}
      {loading && !result && (
        <div
          className="collection-skeleton"
          role="status"
          aria-label="Loading invitations"
        >
          <div />
          <div />
          <div />
        </div>
      )}
      {result && (loading || stale || busy || unknown) && (
        <p role="status">
          {busy || unknown
            ? "Invitation change awaiting confirmation."
            : "Updating invitations…"}{" "}
          {stale
            ? "The rows and counts below are the last confirmed results from the previous search or page."
            : "The rows and counts below are the last confirmed results."}
        </p>
      )}
      {error && (
        <div>
          <p role="alert" className="form-error">
            {error}
          </p>
          <Button variant="neutral" disabled={busy} onClick={onRetry}>
            Retry loading invitations
          </Button>
        </div>
      )}
      {!loading && result && result.invitations.length === 0 && (
        <div className="invitation-empty">
          <EmptyStateIllustration kind="links" />
          <h3>
            {filtered ? "No matching invitations" : "No invitation links yet"}
          </h3>
          <p>
            {filtered
              ? "Change the search or filters to find another invitation."
              : "Create a link above and share it privately."}
          </p>
        </div>
      )}
      {result && result.invitations.length > 0 && (
        <>
          <p role="status">
            {loading || stale ? "Last confirmed: " : ""}
            {result.total} matching invitation{result.total === 1 ? "" : "s"} ·{" "}
            {result.invitations.length} on this page. Showing{" "}
            {(result.page - 1) * result.pageSize + 1}–
            {Math.min(result.page * result.pageSize, result.total)} of{" "}
            {result.total} · Page {result.page} of{" "}
            {Math.max(1, Math.ceil(result.total / result.pageSize))}.
          </p>
          <VirtualList
            items={result.invitations}
            getKey={(row) => row.id}
            label="Invitation links"
            total={result.total}
            offset={(result.page - 1) * result.pageSize}
            resetKey={`${query}:${result.page}:${result.pageSize}`}
            renderItem={(row) => (
              <article className="invitation-row">
                <div>
                  <strong>{invitationRole(row.role)} invitation</strong>
                  <p className="invitation-identity">{row.id}</p>
                  <p>
                    Created by {row.creator.name} · {row.creator.email}
                  </p>
                  <p>
                    Created {invitationDate(row.createdAt)} · Expires{" "}
                    {invitationDate(row.expiresAt)}
                  </p>
                </div>
                <span className="invitation-badge" data-status={row.status}>
                  {row.status}
                </span>
                {row.status === "ready" && (
                  <Button
                    variant="neutral"
                    disabled={busy || unknown || loading}
                    onClick={(event) => openRevoke(row, event.currentTarget)}
                    aria-label={`Revoke ${invitationRole(row.role)} invitation ${row.id}`}
                  >
                    Revoke invitation
                  </Button>
                )}
              </article>
            )}
          />
        </>
      )}
      {result && result.total > 0 && (
        <CollectionPagination
          total={result.total}
          page={result.page}
          pageSize={result.pageSize}
          disabled={busy || unknown || loading}
          onPage={onPage}
          onPageSize={onPageSize}
        />
      )}
      <p>
        Revocation stops future acceptance of copied URLs. Existing Organization
        memberships remain.
      </p>
    </section>
  );
}

function InvitationChoice({
  id,
  label,
  value,
  disabled,
  choices,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  disabled: boolean;
  choices: string[][];
  onChange: (value: string) => void;
}) {
  return (
    <Field id={id} label={label}>
      <Select
        value={value}
        disabled={disabled}
        onValueChange={(value) => {
          if (typeof value === "string") onChange(value);
        }}
      >
        <SelectTrigger id={id}>
          <SelectValue>
            {choices.find((choice) => choice[0] === value)?.[1]}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {choices.map((choice) => (
            <SelectItem key={choice[0]} value={choice[0]}>
              {choice[1]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}
