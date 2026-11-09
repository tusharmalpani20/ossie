import { useEffect, useRef, useState } from "react";
import { IconButton } from "@ossie/ui/components/icon-button";
import { ArrowLeft, RefreshCw } from "lucide-react";
import { RemoveMemberIcon, ManageRoleIcon } from "@ossie/ui/components/member-action-icons";
import "./document-option-dialog.css";
import "./organization-member-action.css";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@ossie/ui/components/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ossie/ui/components/dialog";
import { api, ApiError, type Organization, type Session } from "./api";
import { OrganizationOwnedProjects } from "./OrganizationOwnedProjects";
import {
  organizationMemberError,
  type OrganizationAuthority,
  type OrganizationMember,
  type OrganizationMemberDetail,
  type OrganizationMemberActionKind,
  type OrganizationRole,
  type OwnedProject,
} from "./organization-members-types";

export function OrganizationMemberAction({
  organization,
  kind,
  member,
  actorUserId,
  onClose,
  onBusy,
  onAuthority,
  onOpenProject,
  onComplete,
}: {
  organization: Organization;
  kind: OrganizationMemberActionKind;
  member: OrganizationMember;
  actorUserId: string;
  onClose: () => void;
  onBusy: (busy: boolean) => void;
  onAuthority: (authority: OrganizationAuthority, message?: string) => void;
  onOpenProject: (id: string) => void;
  onComplete: (message: string) => void;
}) {
  const [role, setRole] = useState<OrganizationRole>(
    member.role === "admin" ? "member" : "admin",
  );
  const [expectedRole, setExpectedRole] = useState(member.role);
  const [detail, setDetail] = useState<OrganizationMemberDetail | null>(null);
  const [ownedProjects, setOwnedProjects] = useState<OwnedProject[]>([]);
  const [ownedProjectCount, setOwnedProjectCount] = useState(
    member.ownedProjectCount,
  );
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [pending, setPending] = useState(false);
  const [unknown, setUnknown] = useState(false);
  const [reviewRole, setReviewRole] = useState<OrganizationRole | null>(null);
  const mounted = useRef(false);
  const generation = useRef(0);
  const inFlight = useRef(false);
  const callbacks = useRef({ onBusy, onAuthority, onComplete });
  callbacks.current = { onBusy, onAuthority, onComplete };
  const path = `/api/organizations/${organization.id}/members/${member.userId}`;
  const blocked = pending || unknown;
  const soleAdmin = detail?.member?.role === "admin" && detail.adminCount === 1;
  const targetUnavailable = !!detail && !detail.member;
  const cannotSubmit =
    blocked ||
    loading ||
    !detail ||
    targetUnavailable ||
    soleAdmin ||
    !!loadError ||
    (kind === "remove" && ownedProjectCount > 0) ||
    (kind === "role" && (!!reviewRole || role === expectedRole));
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      generation.current++;
    };
  }, []);
  async function actorSession() {
    const session = await api<Session>("/api/session");
    if (!mounted.current) return null;
    const membership = session.organizations.find(
      (item) => item.id === organization.id,
    );
    if (!session.user || !membership) {
      callbacks.current.onAuthority("denied");
      return null;
    }
    if (membership.role === "member") {
      callbacks.current.onAuthority(
        "member",
        "Your current Organization role is Member. Administrative roster access has ended.",
      );
      return null;
    }
    return session;
  }
  function acceptDetail(next: OrganizationMemberDetail) {
    setDetail(next);
    setOwnedProjects(next.ownedProjects);
    setOwnedProjectCount(
      next.ownedProjectsTotal ?? next.member?.ownedProjectCount ?? 0,
    );
    if (kind === "role" && next.member && next.member.role !== expectedRole)
      setReviewRole(next.member.role);
  }
  useEffect(() => {
    let active = true;
    const token = ++generation.current;
    setLoading(true);
    setLoadError("");
    api<OrganizationMemberDetail>(path)
      .then((next) => {
        if (active && token === generation.current && !inFlight.current)
          acceptDetail(next);
      })
      .catch(async (failure) => {
        if (!active || token !== generation.current || inFlight.current) return;
        setLoadError(organizationMemberError(failure));
        if (
          failure instanceof ApiError &&
          [401, 403, 404].includes(failure.status)
        ) {
          try {
            await actorSession();
          } catch {
            /* Keep the failed read visible; no mutation is offered. */
          }
        }
      })
      .finally(() => {
        if (active && token === generation.current) setLoading(false);
      });
    return () => {
      active = false;
      generation.current++;
    };
  }, [path, retry]);
  function begin() {
    if (inFlight.current) return false;
    inFlight.current = true;
    generation.current++;
    setPending(true);
    setError("");
    callbacks.current.onBusy(true);
    return true;
  }
  function finish(remainsUnknown: boolean) {
    inFlight.current = false;
    if (!mounted.current) return;
    setPending(false);
    setUnknown(remainsUnknown);
    callbacks.current.onBusy(remainsUnknown);
  }
  async function send() {
    if (cannotSubmit || !begin()) return;
    let uncertain = false;
    try {
      const next = await api<{ ok: true; self: boolean }>(
        `${path}/${kind}`,
        kind === "role" ? { expectedRole, role } : {},
      );
      if (!mounted.current) return;
      if (next.self && kind === "remove")
        callbacks.current.onAuthority("denied");
      else if (next.self && kind === "role" && role === "member")
        callbacks.current.onAuthority(
          "member",
          "Your role changed to Member. Direct Project memberships and ownership remain as assigned.",
        );
      else
        callbacks.current.onComplete(
          kind === "remove"
            ? `${member.name} was removed from ${organization.name}. Existing Project content and links remain.`
            : `${member.name} is now an Organization ${role === "admin" ? "Admin" : "Member"}. Direct Project memberships and ownership remain as assigned.`,
        );
    } catch (failure) {
      if (!mounted.current) return;
      uncertain =
        !(failure instanceof ApiError) ||
        failure.status === 0 ||
        failure.status >= 500;
      setError(
        uncertain
          ? "The response could not be confirmed. Check the current membership before retrying or claiming success."
          : organizationMemberError(failure),
      );
      if (failure instanceof ApiError && failure.status === 409) {
        if (failure.data.member) {
          const current = failure.data.member as OrganizationMember;
          setReviewRole(current.role);
          setDetail((previous) =>
            previous ? { ...previous, member: current } : null,
          );
        }
        if (Array.isArray(failure.data.ownedProjects)) {
          setOwnedProjects(failure.data.ownedProjects as OwnedProject[]);
          setOwnedProjectCount(
            Number(
              failure.data.ownedProjectsTotal ??
                failure.data.ownedProjectCount ??
                failure.data.ownedProjects.length,
            ),
          );
        }
        // Recheck last-Admin and ownership guards without replacing the proposal.
        setRetry((value) => value + 1);
      }
      if (
        failure instanceof ApiError &&
        [401, 403, 404].includes(failure.status)
      ) {
        // A missing target is distinct from a lost Organization membership.
        try {
          await actorSession();
        } catch {
          /* Preserve the definite rejection and proposal. */
        }
      }
    } finally {
      finish(uncertain);
    }
  }
  async function check() {
    if (!unknown || !begin()) return;
    let remainsUnknown = true;
    try {
      // Session reads serialize with this actor's writes, including self access loss.
      const session = await actorSession();
      if (!session || !mounted.current) {
        remainsUnknown = false;
        return;
      }
      const next = await api<OrganizationMemberDetail>(path);
      if (!mounted.current) return;
      acceptDetail(next);
      remainsUnknown = false;
      const matches =
        kind === "remove" ? !next.member : next.member?.role === role;
      if (matches)
        callbacks.current.onComplete(
          kind === "remove"
            ? `Current membership checked: ${member.name} no longer belongs to this Organization.`
            : `Current membership checked: ${member.name} is an Organization ${next.member?.role === "admin" ? "Admin" : "Member"}.`,
        );
      else {
        setError(
          next.member
            ? `Current membership checked: ${member.name} is still an Organization ${next.member.role === "admin" ? "Admin" : "Member"}. Review the current state before retrying.`
            : "Current membership checked: this person no longer belongs to the Organization. Their role cannot be changed.",
        );
        if (kind === "role" && next.member && next.member.role !== expectedRole)
          setReviewRole(next.member.role);
      }
    } catch (failure) {
      if (!mounted.current) return;
      setError(organizationMemberError(failure));
      if (
        failure instanceof ApiError &&
        [401, 403, 404].includes(failure.status)
      ) {
        try {
          if (!(await actorSession())) remainsUnknown = false;
        } catch {
          /* Keep recovery pending when authority cannot be confirmed. */
        }
      }
    } finally {
      finish(remainsUnknown);
    }
  }
  const proposedRole = role === "admin" ? "Admin" : "Member";
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !blocked) onClose();
      }}
    >
      <DialogContent className="org-member-dialog document-option-dialog" showCloseButton={!blocked}>
        <header className="document-option-header">
        <DialogTitle>
          {kind === "remove"
            ? `Remove ${member.name}?`
            : `Change ${member.name}'s role`}
        </DialogTitle>
        <DialogDescription className={kind === "role" ? "sr-only" : undefined}>
          {kind === "remove"
            ? `They’ll lose access to ${organization.name} and its Projects.`
            : `Choose their role in ${organization.name}.`}
        </DialogDescription>
        </header>
        <div className="document-option-body">
        <div className="org-member-selected">
          <strong>
            {member.name}
            {member.userId === actorUserId ? " · You" : ""}
          </strong>
          <span>{member.email}</span>
          <span>
            Role:{" "}
            {detail?.member?.role === "admin"
              ? "Admin"
              : detail?.member
                ? "Member"
                : member.role === "admin"
                  ? "Admin"
                  : "Member"}
          </span>
        </div>
        {pending && (
          <div className="org-members-note" role="status">
            {unknown
              ? "Checking the current membership…"
              : kind === "remove"
                ? "Removing member… Waiting for server confirmation."
                : "Changing role… Waiting for server confirmation."}
          </div>
        )}
        {error && (
          <div className="ossie-alert" role="alert">
            {error}
          </div>
        )}
        {loading && (
          <p role="status">
            Checking the current membership and owned Projects…
          </p>
        )}
        {loadError && (
          <div className="ossie-alert" role="alert">
            {loadError}
          </div>
        )}
        {targetUnavailable && (
          <div className="ossie-alert" role="alert">
            This person no longer belongs to the Organization. No further change
            is available.
          </div>
        )}
        {soleAdmin && (
          <div className="org-members-guard" role="status">
            <strong>Last Admin.</strong> Make someone else an Admin before changing
            this role or removing this member.
          </div>
        )}
        {kind === "role" && !soleAdmin && (
          <div className="org-member-role-field">
            <label id="org-proposed-role-label">New role</label>
            <Select
              value={role}
              items={[
                { value: "admin", label: "Admin" },
                { value: "member", label: "Member" },
              ]}
              disabled={blocked || loading || targetUnavailable || soleAdmin}
              onValueChange={(next) => {
                if (next === "admin" || next === "member") {
                  setRole(next);
                  setError("");
                }
              }}
            >
              <SelectTrigger aria-labelledby="org-proposed-role-label">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="admin">Admin</SelectItem>
                <SelectItem value="member">Member</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}
        {reviewRole && !blocked && (
          <div className="ossie-alert" role="alert">
            <p>
              The current role changed to{" "}
              {reviewRole === "admin" ? "Admin" : "Member"}. Your proposed{" "}
              {proposedRole} role remains selected.
            </p>
          </div>
        )}
        {kind === "remove" && ownedProjectCount > 0 && (
          <div className="org-member-owner-blocker">
            <h3>Transfer the owned Projects first</h3>
            <p>
              Transfer these Projects to another Owner first. No new Owner is
              assigned automatically.
            </p>
            <OrganizationOwnedProjects
              path={`${path}/owned-projects`}
              initialItems={ownedProjects}
              initialTotal={ownedProjectCount}
              disabled={blocked}
              onOpenProject={onOpenProject}
              onAccessError={async () => {
                try {
                  await actorSession();
                } catch {
                  /* The list keeps its failure visible. */
                }
              }}
            />
            <p>
              Refresh after transferring all Projects.
            </p>
          </div>
        )}
        {!soleAdmin && <div
          className={`org-member-consequence ${kind === "remove" ? "remove" : ""}`}
        >
          <strong>
            {kind === "remove"
              ? "What stays"
              : `${expectedRole === "admin" ? "Admin" : "Member"} → ${proposedRole}`}
          </strong>
          <p>
            {kind === "remove"
              ? "Their account and other Organizations stay accessible. Documents, Demos, media, Publications and links stay in this Organization’s Projects."
              : role === "admin"
                ? "Can manage this Organization and all its Projects. Direct Project memberships and ownership stay unchanged."
                : "Loses Organization-wide Admin access. Direct Project memberships and ownership stay unchanged."}
          </p>
          {member.userId === actorUserId && (
            <p>
              {kind === "remove"
                ? "You’ll also lose access to this Organization."
                : "You’ll lose access to member administration if you’re no longer an Admin."}
            </p>
          )}
        </div>}
        </div>
        <div className="org-member-dialog-actions document-option-footer">
          <IconButton label="Cancel" variant="neutral" disabled={blocked} onClick={onClose}>
            <ArrowLeft aria-hidden="true" />
          </IconButton>
          {loadError && (<IconButton variant="neutral"
              disabled={blocked}
              onClick={() => setRetry((value) => value + 1)} label="Retry member details"><RefreshCw aria-hidden="true" /></IconButton>)}
          {reviewRole && !blocked && (<IconButton variant="neutral"
              onClick={() => {
                setExpectedRole(reviewRole);
                setReviewRole(null);
                setError("");
              }} label="Review current role"><RefreshCw aria-hidden="true" /></IconButton>)}
          {kind === "remove" && ownedProjectCount > 0 && (<IconButton variant="neutral"
              disabled={blocked}
              onClick={() => setRetry((value) => value + 1)} label="Refresh owned Projects"><RefreshCw aria-hidden="true" /></IconButton>)}
          {unknown ? (
            <IconButton label={pending ? "Checking…" : "Check membership status"} disabled={pending} onClick={check}><RefreshCw aria-hidden="true" /></IconButton>
          ) : soleAdmin ? null : (
            <IconButton
              label={pending ? "Saving…" : kind === "remove" ? `Remove ${member.name}` : "Save role"}
              variant={kind === "remove" ? "danger" : "default"}
              disabled={cannotSubmit}
              onClick={send}
            >
              {kind === "remove" ? <RemoveMemberIcon /> : <ManageRoleIcon />}
            </IconButton>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
