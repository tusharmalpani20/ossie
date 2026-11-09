import { IconButton } from "@ossie/ui/components/icon-button";
import { SearchActionIcon, DeleteActionIcon } from "@ossie/ui/components/ossie-action-icons";
import { ClearFiltersButton } from "@ossie/ui/components/clear-filters-button";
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

const statusLabels = { ready: "Ready to use", used: "Accepted", expired: "Expired", revoked: "Revoked" };
const listDate = (date: string) => new Date(date).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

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
        className="invitation-results-heading sr-only"
      >
        {result
          ? `${result.totalAll} invitation${result.totalAll === 1 ? "" : "s"}`
          : "Invitations"}
      </h2>
      <form className="invitation-filters" onSubmit={event => {
        event.preventDefault();
        if (!busy && !unknown) updateQuery({ invitationsQ: draft, invitationsPage: 1 });
      }}>
        <Field id="invitation-search" label="Search invitations">
          <div className="invitation-search-input">
            <Search aria-hidden="true" />
            <Input
              id="invitation-search"
              type="search"
              placeholder="Reference, creator or recipient email"
              value={draft}
              disabled={busy || unknown}
              onChange={(event) => onDraft(event.target.value)}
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
            ["ready", statusLabels.ready],
            ["used", statusLabels.used],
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
        <div className="invitation-search-actions">
          <IconButton type="submit" variant="neutral" label="Search" disabled={busy || unknown}>
            <SearchActionIcon />
          </IconButton>
          {filtered && <ClearFiltersButton
            label="Clear search and filters"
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
          />}
        </div>
      </form>
      {filtered && (
        <div className="invitation-applied sr-only">
          <p>
            Applied filters: {q && <>search “{q}” · </>}
            {filterRole === "all"
              ? "Any role"
              : invitationRole(filterRole)} ·{" "}
            {status === "all" ? "Any status" : statusLabels[status as Invitation["status"]] ?? status}
          </p>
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
        <p role="status" className={busy || unknown || result.invitations.length > 0 ? undefined : "sr-only"}>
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
          <EmptyStateIllustration kind="invitations" />
          <h3>
            {filtered ? "No matching invitations" : "No invitation links yet"}
          </h3>
          <p>
            {filtered
              ? "Change the search or filters to find another invitation."
              : "Email an invitation or create a link to share privately."}
          </p>
        </div>
      )}
      {result && result.invitations.length > 0 && (
        <>
          <p role="status" className="sr-only">
            {loading || stale ? "Last confirmed: " : ""}
            {result.total} matching invitation{result.total === 1 ? "" : "s"}
          </p>
          <div className="invitation-row-labels" aria-hidden="true">
            <span>Invitation</span><span>Created by</span><span>Created</span><span>Expires</span><span>Status</span><span>Action</span>
          </div>
          <VirtualList
            rowGap={0}
            items={result.invitations}
            getKey={(row) => row.id}
            label="Invitation links"
            total={result.total}
            offset={(result.page - 1) * result.pageSize}
            resetKey={`${query}:${result.page}:${result.pageSize}`}
            renderItem={(row) => (
              <article className="invitation-row">
                <div className="invitation-row-identity">
                  <strong>{invitationRole(row.role)} invitation</strong>
                  {row.recipientEmail && <span className="invitation-recipient" title={row.recipientEmail}>{row.recipientEmail}</span>}
                  {row.recipientEmail && <small className="invitation-email-state">{row.emailState === "accepted" ? "Accepted by email provider" : row.emailState === "failed" ? "Delivery failed" : row.emailState === "cancelled" ? "Email cancelled" : "Email queued"}</small>}
                  <dl className="invitation-row-reference"><dt className="sr-only">Reference</dt><dd className="invitation-identity" title={row.id}>{row.id}</dd></dl>
                </div>
                <dl className="invitation-row-details">
                  <div><dt>Created by</dt><dd title={row.creator.name}>{row.creator.name}</dd></div>
                  <div><dt>Created</dt><dd><time dateTime={row.createdAt}>{listDate(row.createdAt)}</time></dd></div>
                  <div><dt>Link expires</dt><dd><time dateTime={row.expiresAt}>{listDate(row.expiresAt)}</time></dd></div>
                </dl>
                <span className="invitation-badge" data-status={row.status}>
                  {statusLabels[row.status]}
                </span>
                {row.status === "ready" && (
                  <IconButton
                    density="compact"
                    variant="danger"
                    disabled={busy || unknown || loading}
                    onClick={(event) => openRevoke(row, event.currentTarget)}
                    label={`Revoke ${invitationRole(row.role)} invitation reference ${row.id} created by ${row.creator.name} on ${invitationDate(row.createdAt)}`}
                  >
                    <DeleteActionIcon />
                  </IconButton>
                )}
              </article>
            )}
          />
        </>
      )}
      {result && (
        <CollectionPagination
          total={result.total}
          page={result.page}
          pageSize={result.pageSize}
          disabled={busy || unknown || loading}
          onPage={onPage}
          onPageSize={onPageSize}
        />
      )}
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
