import { useEffect, useRef, useState } from "react";
import { Button } from "@ossie/ui/components/button";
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
      <DialogContent className="org-member-dialog" showCloseButton={!blocked}>
        <DialogTitle>
          {kind === "remove"
            ? `Remove ${member.name} from ${organization.name}?`
            : `Change ${member.name}'s Organization role`}
        </DialogTitle>
        <DialogDescription>
          {kind === "remove"
            ? "Removal ends Organization and direct Project access. Owned Projects need a new Owner first."
            : `Review the current and proposed Organization roles for ${member.name} in ${organization.name}.`}
        </DialogDescription>
        <div className="org-member-selected">
          <strong>
            {member.name}
            {member.userId === actorUserId ? " · You" : ""}
          </strong>
          <span>{member.email}</span>
          <span>
            Last confirmed role:{" "}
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
            <Button
              variant="neutral"
              disabled={blocked}
              onClick={() => setRetry((value) => value + 1)}
            >
              Retry member details
            </Button>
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
            <strong>{member.name} is the last Admin.</strong> Appoint another
            Organization Admin before demoting or removing {member.name}. The
            server rechecks this guard on every change.
          </div>
        )}
        {kind === "role" && (
          <div className="org-member-role-field">
            <label id="org-proposed-role-label">New Organization role</label>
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
            <Button
              variant="neutral"
              onClick={() => {
                setExpectedRole(reviewRole);
                setReviewRole(null);
                setError("");
              }}
            >
              Review current role
            </Button>
          </div>
        )}
        {kind === "remove" && ownedProjectCount > 0 && (
          <div className="org-member-owner-blocker">
            <h3>Transfer the owned Projects first</h3>
            <p>
              {member.name} still owns these Projects. No replacement Owner is
              chosen automatically.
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
              Return here after transferring every Project and refresh the
              member details.
            </p>
            <Button
              variant="neutral"
              disabled={blocked}
              onClick={() => setRetry((value) => value + 1)}
            >
              Refresh owned Projects
            </Button>
          </div>
        )}
        <div
          className={`org-member-consequence ${kind === "remove" ? "remove" : ""}`}
        >
          <strong>
            {kind === "remove"
              ? "When confirmed"
              : `Proposed change: ${expectedRole === "admin" ? "Admin" : "Member"} → ${proposedRole}`}
          </strong>
          <p>
            {kind === "remove"
              ? "Organization membership and direct Project memberships end. Existing Documents, Demos, media, Publications, and links remain Project-owned. The account and access to other Organizations remain."
              : role === "admin"
                ? "Admin grants administrative access across this Organization and every Project. Existing direct Project memberships and ownership remain as assigned."
                : "Member ends inherited administrative access across this Organization's Projects. Existing direct Project memberships and ownership remain as assigned."}
          </p>
          {member.userId === actorUserId && (
            <p>
              You are changing your own access. This screen will refresh your
              session and hide the administrative roster when access ends.
            </p>
          )}
        </div>
        <div className="org-member-dialog-actions">
          <Button variant="neutral" disabled={blocked} onClick={onClose}>
            Cancel
          </Button>
          {unknown ? (
            <Button disabled={pending} onClick={check}>
              {pending ? "Checking…" : "Check membership status"}
            </Button>
          ) : (
            <Button
              variant={kind === "remove" ? "danger" : "default"}
              disabled={cannotSubmit}
              onClick={send}
            >
              {pending
                ? "Saving…"
                : kind === "remove"
                  ? `Remove ${member.name}`
                  : `Make ${member.name} a${role === "admin" ? "n" : ""} ${proposedRole}`}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
