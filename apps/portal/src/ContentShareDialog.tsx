import { linkSlugConflictMessage } from "./link-operation-controller";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  validateDocumentLinkCreateProposal,
  validateDemoLinkCreateProposal,
  type DemoLink,
  type DemoPublication,
  type DocumentLink,
  type DocumentPublication,
} from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ossie/ui/components/dialog";
import { Field, fieldDescription } from "@ossie/ui/components/field";
import { Textarea } from "@ossie/ui/components/textarea";
import { Input } from "@ossie/ui/components/input";
import type { useDocumentLinks } from "./useDocumentLinks";
import type { useDemoLinks } from "./useDemoLinks";
import { demoLinkPublicationCandidates } from "./demo-link-review-validation";
import {
  linkPublicationCandidates,
  linkUrl,
  suggestedLinkSlug,
  utcExpiry,
} from "./link-review-validation";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@ossie/ui/components/tabs";
import { ContentLinkDuplicatePanel } from "./ContentLinkDuplicatePanel";
import { useLinkDuplicate } from "./useLinkDuplicate";
import { ContentLinkRenamePanel } from "./ContentLinkRenamePanel";
import { DemoEmbedPanel } from "./DemoEmbedPanel";
import { DocumentEmbedPanel } from "./DocumentEmbedPanel";
import { DocumentExportPanel } from "./DocumentExportPanel";
import { publicationTimestamp } from "./publication-timestamp";
import "./document-share.css";
import { navigate } from "./navigation";
import { shareLinkAnalyticsParams } from "./shared-links-navigation";
function timestamp(value: string) {
  return (
    new Date(value).toLocaleString("en-GB", {
      timeZone: "UTC",
      dateStyle: "medium",
      timeStyle: "short",
    }) + " UTC"
  );
}
function status(link: DocumentLink | DemoLink) {
  return link.revokedAt
    ? "Revoked"
    : link.expiresAt && Date.parse(link.expiresAt) <= Date.now()
      ? "Expired"
      : "Active at last refresh";
}
export type ContentShareDialogCommonProps = {
  open: boolean;
  contentId: string;
  projectId: string;
  onClose(): void;
  onAccessLost(): void;
  onBusyChange?(busy: boolean): void;
  /** A collection entry selects this exact Link only after a fresh private review. */
  initialLinkId?: string;
  onAnalytics?(linkId?: string): void;
  finalFocus: () => HTMLElement | null;
};
export type ContentShareDialogProps = ContentShareDialogCommonProps & (
  | { contentKind: "document"; publication?: DocumentPublication; links: ReturnType<typeof useDocumentLinks> }
  | { contentKind: "demo"; publication?: DemoPublication; links: ReturnType<typeof useDemoLinks> }
);
/** Public Links address immutable copies; this flow never writes editor history. */
export function ContentShareDialog(props: ContentShareDialogProps) {
  const contentLabel = props.contentKind === "document" ? "Document" : "Demo";
  const [tab, setTab] = useState("link");
  const [exportActions, setExportActions] = useState<HTMLDivElement | null>(null);
  const links = props.links;
  const { review, view } = links;
  const duplicateRuntime = useLinkDuplicate({ contentId: props.contentId, projectId: props.projectId,
    readable: !view.accessDenied, online: links.online, parentBusy: links.busy,
    onTargetUnavailable: () => links.refresh() });
  const busy = links.busy || duplicateRuntime.busy;
  const isBusy = () => links.busy || duplicateRuntime.blocked();
  const busyCallback = useRef(props.onBusyChange); busyCallback.current = props.onBusyChange;
  useEffect(() => { busyCallback.current?.(busy); }, [busy]);
  useEffect(() => () => busyCallback.current?.(false), []);
  const [duplicate, setDuplicate] = useState<{ link: DocumentLink | DemoLink; publication: DocumentPublication | DemoPublication; url: string } | null>(null);
  const activeDuplicate = duplicate?.link.contentId === props.contentId && duplicate.link.projectId === props.projectId && duplicate.link.kind === props.contentKind;
  const duplicateInvoker = useRef<HTMLElement | null>(null);
  const popup = useRef<HTMLDivElement>(null),
    heading = useRef<HTMLHeadingElement>(null),
    nameInput = useRef<HTMLInputElement>(null),
    slugInput = useRef<HTMLInputElement>(null),
    expiryInput = useRef<HTMLInputElement>(null);
  const slugFocusIntent = useRef(false), internalFocus = useRef(false), submitInvoker = useRef<Element | null>(null);
  const [name, setName] = useState(""),
    [slug, setSlug] = useState(""),
    [expiry, setExpiry] = useState(""),
    [publicationId, setPublicationId] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({}),
    [revoke, setRevoke] = useState<DocumentLink | DemoLink | null>(null),
    [showForm, setShowForm] = useState(!props.initialLinkId);
  const initialLinkApplied = useRef<string | null>(null);
  const entryKey = `${props.projectId}:${props.contentKind}:${props.contentId}:${props.initialLinkId ?? ""}`;
  const [entryPublication, setEntryPublication] = useState<{ key: string; id: string } | null>(null);
  // Freeze the entry's immutable copy; later source choices and review refreshes
  // must not reset Export or make an old Link silently export the latest copy.
  const exportPublicationId = props.publication?.id ?? (entryPublication?.key === entryKey ? entryPublication.id : undefined);
  const [entryError, setEntryError] = useState("");
  const [rename, setRename] = useState<DocumentLink | DemoLink | null>(null);
  const renameInvoker = useRef<HTMLElement | null>(null);
  const backFromRename = () => {
    if (isBusy()) return;
    // Keep focus inside the dialog before removing Rename's focused control;
    // otherwise Base UI queues popup focus after our restored invoker focus.
    popup.current?.focus();
    setRename(null);
    links.dismiss();
    const invokerId = renameInvoker.current?.id;
    requestAnimationFrame(() => {
      const target = invokerId ? document.getElementById(invokerId) : null;
      if (target && popup.current?.contains(target)) target.focus();
    });
  };
  const backFromDuplicate = () => {
    if (isBusy()) return;
    popup.current?.focus();
    duplicateRuntime.dismiss();
    setDuplicate(null);
    void links.refresh();
    const invokerId = duplicateInvoker.current?.id;
    requestAnimationFrame(() => {
      const target = invokerId ? document.getElementById(invokerId) : null;
      if (target && popup.current?.contains(target)) target.focus();
    });
  };
  const [selected, setSelected] = useState<DocumentLink | DemoLink | null>(null),
    [copy, setCopy] = useState(""),
    [copying, setCopying] = useState(false);
  const copySequence = useRef(0);
  useEffect(() => {
    setTab("link");
    setName("");
    setSlug("");
    setExpiry("");
    setPublicationId("");
    setErrors({});
    slugFocusIntent.current = false;
    setRevoke(null);
    setRename(null);
    setDuplicate(null);
    setShowForm(!props.initialLinkId);
    initialLinkApplied.current = null;
    setEntryPublication(null);
    setEntryError("");
    setSelected(null);
    setCopy("");
    setCopying(false);
    copySequence.current++;
  }, [props.contentId, props.projectId, props.contentKind, props.initialLinkId]);
  useEffect(() => {
    if (!props.open) { initialLinkApplied.current = null; return; }
    if (!props.initialLinkId || !review || !links.currentVerified || links.loading || busy || rename || duplicate
      || initialLinkApplied.current === props.initialLinkId) return;
    const link = review.links.find(item => item.id === props.initialLinkId);
    initialLinkApplied.current = props.initialLinkId;
    if (link) setEntryPublication({ key: entryKey, id: link.publicationId });
    setSelected(link ?? null);
    setShowForm(false);
    setEntryError(link ? "" : "This Link is unavailable. Refresh the collection before selecting another Link.");
  }, [props.open, props.initialLinkId, review, links.currentVerified, links.loading, busy, rename, duplicate]);
  useEffect(() => {
    if (view.accessDenied) {
      setName("");
      setSlug("");
      setExpiry("");
      setPublicationId("");
      setErrors({});
      setRevoke(null);
      setRename(null);
      setDuplicate(null);
      setSelected(null);
      setEntryError("");
      setEntryPublication(null);
      setCopy("");
      setCopying(false);
      copySequence.current++;
    }
  }, [view.accessDenied]);
  const selection = useMemo(() => {
    try {
      return {
        candidates: props.contentKind === "document"
          ? linkPublicationCandidates(props.links.review, props.publication, props.contentId, props.projectId)
          : demoLinkPublicationCandidates(props.links.review, props.publication, props.contentId, props.projectId),
        error: "",
      };
    } catch {
      return {
        candidates: [],
        error:
          "The selected published copy could not be verified. Close Share and review the copy again.",
      };
    }
  }, [review, props.publication, props.contentId, props.projectId, props.contentKind]);
  useEffect(() => {
    if (!props.open || busy || rename || duplicate || !props.publication || selection.error)
      return;
    setTab("link");
    setPublicationId(props.publication.id);
    setShowForm(true);
    setSelected(null);
    setRevoke(null);
    setSlug(suggestedLinkSlug(props.publication.title));
  }, [props.open, props.publication?.id]);
  useEffect(() => {
    if (publicationId || selection.error) return;
    const candidate = props.publication
      ? selection.candidates.find((p) => p.id === props.publication!.id)
      : review?.publication;
    if (candidate) {
      setPublicationId(candidate.id);
      setSlug(suggestedLinkSlug(candidate.title));
    }
  }, [review, publicationId, selection, props.publication]);
  useEffect(() => {
    if (view.phase === "confirmed" && view.operation && view.operation.action !== "rename") {
      setSelected(view.operation.link);
      setShowForm(false);
      setRevoke(null);
      setCopy("");
    }
  }, [view.phase, view.operation]);
  useEffect(
    () => () => {
      copySequence.current++;
    },
    [],
  );
  // Keep downstream config/source effects stable when only form fields change.
  const documentCandidates = useMemo(() => selection.candidates.filter(
    (p): p is DocumentPublication => p.kind === "document",
  ), [selection]);
  const demoCandidates = useMemo(() => selection.candidates.filter(
    (p): p is DemoPublication => p.kind === "demo",
  ), [selection]);
  const target = selection.candidates.find((p) => p.id === publicationId);
  const receiptLink = view.operation?.link;
  const liveSelected =
    selected && review?.links.find((l) => l.id === selected.id);
  const displayed = liveSelected || selected;
  const url =
    displayed && review ? linkUrl(review.publicBaseUrl, displayed) : "";
  useEffect(() => {
    copySequence.current++;
    setCopy("");
    setCopying(false);
  }, [url]);
  const futureUrl =
    review &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) &&
    slug.length >= 2 &&
    slug.length <= 63
      ? linkUrl(review.publicBaseUrl, {
          path: {
            organizationSlug: review.organizationSlug,
            projectSlug: review.projectSlug,
            linkSlug: slug,
          },
        })
      : "";
  const slugError = errors.slug || (view.phase === "failed" && view.slugConflict === slug
    ? linkSlugConflictMessage : "");
  const title = view.accessDenied
    ? `This ${contentLabel} is unavailable`
    : view.phase === "pending"
      ? view.proposal?.action === "revoke"
        ? "Revoking this Link"
        : view.proposal?.action === "rename" ? "Saving Link name" : "Creating this Link"
      : view.phase === "unknown"
        ? "Link status not confirmed"
        : revoke
          ? `Revoke “${revoke.name}”?`
          : view.phase === "confirmed" && !showForm
            ? view.operation?.action === "revoke"
              ? "Link revocation confirmed"
              : view.operation?.action === "rename" ? "Link name update confirmed" : "Link creation confirmed"
            : `Share ${contentLabel.toLowerCase()}`;
  useLayoutEffect(() => {
    if (!props.open || !popup.current) return;
    if (showForm && review?.canManage && view.phase === "failed" && typeof view.slugConflict === "string") {
      const currentFocus = document.activeElement;
      if (slugFocusIntent.current && view.slugConflict === slug && !slugInput.current?.disabled &&
        (currentFocus === document.body || currentFocus === heading.current || currentFocus === submitInvoker.current))
        slugInput.current?.focus();
      slugFocusIntent.current = false;
      return;
    }
    if (
      !popup.current.contains(document.activeElement) ||
      document.activeElement?.matches(":disabled")
    ) {
      internalFocus.current = true;
      heading.current?.focus();
      internalFocus.current = false;
    }
  }, [props.open, view.phase, view.slugConflict, revoke, showForm, review?.canManage]);
  const reviewedRevoke =
    revoke &&
    review?.links.find(
      (link) =>
        link.id === revoke.id &&
        link.revision === revoke.revision &&
        !link.revokedAt,
    );
  const create = async () => {
    const next: Record<string, string> = {};
    if (!name.trim() || name.length > 255)
      next.name = "Enter a Link name between 1 and 255 characters.";
    if (
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ||
      slug.length < 2 ||
      slug.length > 63
    )
      next.slug = "Use 2–63 lowercase letters, numbers and single hyphens.";
    let expiresAt: string | null = null;
    try {
      expiresAt = utcExpiry(expiry);
      if (expiresAt && Date.parse(expiresAt) <= Date.now())
        next.expiry = "Choose a future UTC date and time.";
    } catch {
      next.expiry = "Enter a valid UTC date and time.";
    }
    setErrors(next);
    if (Object.keys(next).length) {
      (next.name
        ? nameInput
        : next.expiry
          ? expiryInput
          : slugInput
      ).current?.focus();
      return;
    }
    if (!target) return;
    try {
      const validateCreate = props.contentKind === "document" ? validateDocumentLinkCreateProposal : validateDemoLinkCreateProposal;
      const proposal = validateCreate({
        publicationId: target.id,
        name,
        slug,
        expiresAt,
      });
      submitInvoker.current = document.activeElement;
      slugFocusIntent.current = true;
      await links.create(proposal);
    } catch {
      setErrors({
        name: "Enter a valid Link name without control characters.",
      });
      nameInput.current?.focus();
    }
  };
  const copyUrl = async () => {
    if (!url || copying) return;
    const attempt = ++copySequence.current;
    setCopy("");
    setCopying(true);
    try {
      await navigator.clipboard.writeText(url);
      if (copySequence.current === attempt) setCopy("Copied to clipboard.");
    } catch {
      if (copySequence.current === attempt)
        setCopy(
          "Copy was not allowed. Select the full URL below and copy it manually.",
        );
    } finally {
      if (copySequence.current === attempt) setCopying(false);
    }
  };
  const selectLink = (link: DocumentLink | DemoLink) => {
    copySequence.current++;
    setEntryError("");
    setCopying(false);
    setSelected(link);
    setCopy("");
    setShowForm(false);
    setRevoke(null);
  };
  return (
    <Dialog
      open={props.open}
      onOpenChange={(next) => {
        if (!next && !isBusy()) {
          if (duplicate) backFromDuplicate();
          else if (rename) backFromRename();
          else props.onClose();
        }
      }}
    >
      <DialogContent
        ref={popup}
        className="document-share-dialog"
        onPointerDownCapture={() => { if (view.phase === "pending") slugFocusIntent.current = false; }}
        onKeyDownCapture={() => { if (view.phase === "pending") slugFocusIntent.current = false; }}
        onFocusCapture={() => {
          if (view.phase === "pending" && !internalFocus.current) slugFocusIntent.current = false;
        }}
        initialFocus={heading}
        finalFocus={props.finalFocus}
        showCloseButton={!busy && !rename && !duplicate}
      >
        {rename && rename.contentId === props.contentId && rename.projectId === props.projectId && rename.kind === props.contentKind && !view.accessDenied ? <ContentLinkRenamePanel key={rename.id} link={rename} links={links}
          publication={review?.publications.find(p => p.id === rename.publicationId)}
          url={review ? linkUrl(review.publicBaseUrl, rename) : ""} onBack={backFromRename} /> : null}
        {duplicate && activeDuplicate && !view.accessDenied ? <ContentLinkDuplicatePanel key={duplicate.link.id} original={duplicate.link}
          publication={duplicate.publication} originalUrl={duplicate.url} duplicate={duplicateRuntime} online={links.online} onBack={backFromDuplicate} /> : null}
        <div className="document-share-default" hidden={(!!rename || !!activeDuplicate) && !view.accessDenied}>
        <div className="document-share-body">
          {(!rename && !activeDuplicate || view.accessDenied) && <DialogTitle ref={heading} tabIndex={-1}>
            {title}
          </DialogTitle>}
          {(!rename && !activeDuplicate || view.accessDenied) && <DialogDescription>
            {revoke
              ? "After confirmation, readers and embeds using this Link become unavailable. Other Links and the published copy remain."
              : tab === "export" ? "Download an immutable Publication or an explicitly reviewed saved Draft. Prepare the file, then choose Download."
              : "Share one immutable published copy. Draft edits and later publications do not change existing Links."}
          </DialogDescription>}
          {!revoke && <Button variant="neutral" disabled={busy || !links.currentVerified}
            onClick={() => {
              props.onClose();
              if (props.onAnalytics) { props.onAnalytics(); return; }
              navigate(`/projects/${props.projectId}?${new URLSearchParams({ view: "analytics", contentId: props.contentId, analyticsKind: props.contentKind })}`);
            }}>View {props.contentKind === "demo" ? "Demo" : "Document"} analytics</Button>}
          <Tabs value={tab} onValueChange={value => { if (!busy && !revoke && value) setTab(String(value)); }}>
            <TabsList aria-label="Share options" className="document-share-tabs">
              <TabsTrigger value="link" disabled={busy || !!revoke}>Link</TabsTrigger>
              <TabsTrigger value="embed" disabled={busy || !!revoke}>Embed</TabsTrigger>
              {props.contentKind === "document" && <TabsTrigger value="export" disabled={busy || !!revoke}>Export</TabsTrigger>}
            </TabsList>
          {(selection.error || links.error || view.error) && (
            <p className="form-error" role="alert">
              {selection.error || links.error || view.error}
            </p>
          )}
          {entryError && !view.accessDenied && <p className="form-error" role="alert">{entryError}</p>}
          {!links.online && (
            <p className="content-note" role="status">
              Reconnect to create, rename, revoke or check a Link.
            </p>
          )}
          {links.loading && (
            <p role="status" aria-busy="true">
              Refreshing current Links and permission…
            </p>
          )}
          <TabsContent value="link" keepMounted>
          {!view.accessDenied && (
            <>
              {links.busy && (
                <section className="document-share-notice" role="status">
                  <strong>
                    {view.phase === "unknown"
                      ? "Check before another action"
                      : "Do not submit again"}
                  </strong>
                  <p>
                    {view.proposal?.action === "revoke"
                      ? "The Link may still be accessible. Its current status is unverified until this exact operation is reconciled."
                      : view.proposal?.action === "rename" ? "The name may already have changed. Check this exact operation before trying again." : "The Link may already have been created. Check this exact operation before trying again."}
                  </p>
                </section>
              )}
              {!links.currentVerified && receiptLink && (
                <p className="content-note">
                  The operation is confirmed. Refresh current Links before
                  relying on current access status.
                </p>
              )}
              {target && showForm && !revoke && (
                <section className="document-share-publication">
                  <strong>{target.title}</strong>
                  <p>
                    Published {publicationTimestamp(target.publishedAt)} by{" "}
                    {target.publishedBy.name} · {target.kind === "document" ? `${target.blockCount} blocks` : `${target.screenCount} ${target.screenCount === 1 ? "Screen" : "Screens"}`}
                  </p>
                  <p>This Link will keep this published copy.</p>
                  {review && selection.candidates.length > 1 && (
                    <div
                      className="document-share-targets"
                      aria-label="Choose published copy"
                    >
                      {selection.candidates.map((p) => (
                        <Button
                          key={p.id}
                          variant="neutral"
                          aria-pressed={p.id === publicationId}
                          disabled={busy}
                          onClick={() => setPublicationId(p.id)}
                        >
                          {p.title} · {publicationTimestamp(p.publishedAt)}
                        </Button>
                      ))}
                    </div>
                  )}
                </section>
              )}
              {displayed && url && !showForm && !revoke && (
                <section className="document-share-publication">
                  <h2>{displayed.name}</h2>
                  <p>
                    {
                      review?.publications.find(
                        (p) => p.id === displayed.publicationId,
                      )?.title
                    }{" "}
                    · Public ·{" "}
                    {displayed.expiresAt
                      ? `Expires ${timestamp(displayed.expiresAt)}`
                      : "No expiry"}
                  </p>
                  <p>
                    {links.currentVerified && liveSelected
                      ? status(displayed)
                      : "Current access status unverified"}{" "}
                  </p>
                  {copy && (
                    <p role="status" className="document-share-copy">
                      {copy}
                    </p>
                  )}
                  <label htmlFor="document-share-url">Full public URL</label>
                  <Textarea
                    id="document-share-url"
                    className="document-share-url"
                    readOnly
                    value={url}
                    rows={3}
                    onFocus={(event) => event.currentTarget.select()}
                  />
                  <p>The readable address is public and can be guessed.</p>
                  <div className="document-share-actions">
                    <Button
                      variant="neutral"
                      disabled={copying}
                      onClick={() => void copyUrl()}
                    >
                      {copying ? "Copying…" : "Copy Link"}
                    </Button>
                    <a
                      className="document-share-open"
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Open reader ↗
                    </a>
                  </div>
                </section>
              )}
              {revoke && !reviewedRevoke && (
                <p className="form-error" role="alert">
                  This Link changed. Refresh Links, then cancel and review its
                  current revision before revoking.
                </p>
              )}
              {revoke && (
                <section className="document-share-notice">
                  <h2>{revoke.name}</h2>
                  <p>
                    Public ·{" "}
                    {
                      review?.publications.find(
                        (p) => p.id === revoke.publicationId,
                      )?.title
                    }
                  </p>
                  <p>
                    A revoked public address cannot be reused. Create a new Link
                    with a new slug to share again.
                  </p>
                </section>
              )}
              {review && !revoke && (
                <section className="document-share-list">
                  <h2>Sharing Links</h2>
                  <p>
                    Each Link retains its own published copy and analytics.
                  </p>
                  {!review.links.length && <p>No public Links yet.</p>}
                  {review.links.map((link) => (
                    <article key={link.id} className="document-share-row">
                      <strong>{link.name}</strong>
                      <p>
                        {
                          review.publications.find(
                            (p) => p.id === link.publicationId,
                          )?.title
                        }{" "}
                        · Published{" "}
                        {publicationTimestamp(
                          review.publications.find(
                            (p) => p.id === link.publicationId,
                          )!.publishedAt,
                        )}
                      </p>
                      <p>
                        {links.currentVerified && !links.busy
                          ? status(link)
                          : `Last confirmed: ${status(link)}`}{" "}
                        · Public ·{" "}
                        {link.expiresAt
                          ? `Expires ${timestamp(link.expiresAt)}`
                          : "No expiry"}
                      </p>
                      <div className="document-share-actions document-share-row-actions">
                        <Button variant="neutral" disabled={busy || !links.currentVerified}
                          onClick={() => {
                            props.onClose();
                            if (props.onAnalytics) { props.onAnalytics(link.id); return; }
                            const params=shareLinkAnalyticsParams({contentId:props.contentId,linkId:link.id,kind:props.contentKind});
                            navigate(`/projects/${props.projectId}?${params}`);
                          }}>View analytics</Button>
                        <Button
                          variant="neutral"
                          disabled={busy}
                          onClick={() => selectLink(link)}
                        >
                          View / Copy Link
                        </Button>
                        <Button id={`content-link-duplicate-${link.id}`} variant="neutral" disabled={!links.canManage || busy || !links.online}
                          onClick={event => {
                            if (isBusy() || !review) return;
                            const published = review.publications.find(item => item.id === link.publicationId);
                            if (!published) return;
                            duplicateInvoker.current = event.currentTarget;
                            setRename(null); setRevoke(null);
                            setDuplicate({ link: structuredClone(link), publication: structuredClone(published), url: linkUrl(review.publicBaseUrl, link) });
                          }}>Duplicate</Button>
                        <Button id={`content-link-rename-${link.id}`} variant="neutral" disabled={!links.canManage || busy || !links.online}
                          onClick={event => {
                            renameInvoker.current = event.currentTarget;
                            setRename(structuredClone(link));
                            links.dismiss();
                          }}>Rename…</Button>
                        {!link.revokedAt && (
                          <Button
                            variant="neutral"
                            disabled={
                              !links.canManage || busy || !links.online
                            }
                            onClick={() => {
                              setRevoke(structuredClone(link));
                              links.dismiss();
                            }}
                          >
                            Revoke…
                          </Button>
                        )}
                      </div>
                    </article>
                  ))}
                </section>
              )}
              {review && !review.canManage && (
                <p className="content-note">
                  Read-only. A Project Owner or Organization Admin can create,
                  rename and revoke Links.
                </p>
              )}
              {/* Retain a submitted proposal while its exact outcome is unresolved. */}
              {showForm && !revoke && review && (review.canManage || links.busy) && (
                <form
                  id="document-share-create"
                  className="document-share-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void create();
                  }}
                >
                  <h2>
                    {review.links.length
                      ? "Create another Link"
                      : "Create a Link"}
                  </h2>
                  {!target ? (
                    <p>Publish this {contentLabel} before creating a Link.</p>
                  ) : (
                    <>
                      <Field
                        id="document-share-name"
                        label="Link name"
                        error={errors.name}
                      >
                        <Input
                          id="document-share-name"
                          ref={nameInput}
                          value={name}
                          maxLength={255}
                          disabled={!links.canManage || busy}
                          aria-invalid={!!errors.name}
                          aria-describedby={fieldDescription(
                            "document-share-name",
                            undefined,
                            errors.name,
                          )}
                          onChange={(event) => setName(event.target.value)}
                        />
                      </Field>
                      <div className="document-share-columns">
                        <div>
                          <strong>Audience</strong>
                          <p className="document-share-audience">Public</p>
                        </div>
                        <Field
                          id="document-share-expiry"
                          label="Expiry (UTC, optional)"
                          help="Leave empty for no expiry. Times are interpreted in UTC."
                          error={errors.expiry}
                        >
                          <Input
                            id="document-share-expiry"
                            ref={expiryInput}
                            type="datetime-local"
                            value={expiry}
                            disabled={!links.canManage || busy}
                            aria-invalid={!!errors.expiry}
                            aria-describedby={fieldDescription(
                              "document-share-expiry",
                              "Leave empty for no expiry. Times are interpreted in UTC.",
                              errors.expiry,
                            )}
                            onChange={(event) => setExpiry(event.target.value)}
                          />
                        </Field>
                      </div>
                      <Field
                        id="document-share-slug"
                        label="Public Link slug · unique in this Project"
                        help="Use 2–63 lowercase letters, numbers and single hyphens. Revoked and expired slugs cannot be reused."
                        error={slugError}
                      >
                        <Input
                          id="document-share-slug"
                          ref={slugInput}
                          value={slug}
                          maxLength={63}
                          disabled={!links.canManage || busy}
                          aria-invalid={!!slugError}
                          aria-describedby={fieldDescription(
                            "document-share-slug",
                            "slug-help",
                            slugError,
                          )}
                          onChange={(event) => {
                            slugFocusIntent.current = false;
                            setSlug(event.target.value);
                            setErrors(previous => ({ ...previous, slug: "" }));
                          }}
                        />
                      </Field>
                      {futureUrl && (
                        <p className="document-share-future">{futureUrl}</p>
                      )}
                    </>
                  )}
                </form>
              )}
            </>
          )}
          </TabsContent>
          <TabsContent value="embed" keepMounted>
            {!view.accessDenied && (props.contentKind === "document"
              ? <DocumentEmbedPanel contentId={props.contentId} links={props.links.review?.links ?? []}
                  initialLinkId={props.initialLinkId} initialPublicationId={props.publication?.id}
                  publications={documentCandidates} publicBaseUrl={review?.publicBaseUrl ?? null}
                  verified={links.currentVerified} readOnly={!links.canManage} busy={busy}
                  active={props.open && !rename && !duplicate && tab === "embed"} onRefresh={() => void links.refresh()} />
              : <DemoEmbedPanel contentId={props.contentId} links={props.links.review?.links ?? []}
                  initialLinkId={props.initialLinkId} initialPublicationId={props.publication?.id}
                  publications={demoCandidates} publicBaseUrl={review?.publicBaseUrl ?? null}
                  verified={links.currentVerified} readOnly={!links.canManage} busy={busy}
                  active={props.open && !rename && !duplicate && tab === "embed"} onRefresh={() => void links.refresh()} />)}
          </TabsContent>
          {props.contentKind === "document" && <TabsContent value="export" keepMounted>
            {!view.accessDenied && <DocumentExportPanel key={`${props.projectId}:${props.contentId}`} contentId={props.contentId} projectId={props.projectId}
              publications={documentCandidates} initialPublicationId={exportPublicationId} actionContainer={exportActions}
              active={props.open && !rename && !duplicate && tab === "export" && (!props.initialLinkId || !!exportPublicationId)} busy={busy} onAccessLost={props.onAccessLost} />}
          </TabsContent>}
          </Tabs>
        </div>
        <footer className="document-share-footer">
          <div className="document-export-footer" ref={setExportActions} hidden={tab !== "export" || view.accessDenied} />
          <Button
            variant="neutral"
            disabled={busy}
            onClick={props.onClose}
          >
            Done
          </Button>
          {tab === "link" && (view.phase === "unknown" ? (
            <Button disabled={!links.online} onClick={() => void links.check()}>
              Check Link status
            </Button>
          ) : view.phase === "pending" ? (
            <Button disabled>
              {view.proposal?.action === "revoke" ? "Revoking…" : view.proposal?.action === "rename" ? "Saving…" : "Creating…"}
            </Button>
          ) : revoke ? (
            <>
              <Button variant="neutral" onClick={() => setRevoke(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                disabled={!reviewedRevoke || !links.canManage || !links.online}
                onClick={() =>
                  void links.revoke({
                    linkId: revoke.id,
                    revision: revoke.revision,
                  })
                }
              >
                Revoke Link
              </Button>
            </>
          ) : !review?.canManage ? null : showForm ? (
            <Button
              type="submit"
              form="document-share-create"
              disabled={!target || !links.canManage || !links.online}
            >
              Create Link ↗
            </Button>
          ) : (
            <Button
              disabled={!links.canManage}
              onClick={() => {
                setShowForm(true);
                setSelected(null);
                setName("");
                setSlug(suggestedLinkSlug(target?.title ?? "public-link"));
                setExpiry("");
                links.dismiss();
              }}
            >
              Create another Link
            </Button>
          ))}
          {tab !== "export" && !busy && !view.accessDenied && (
            <Button
              variant="neutral"
              disabled={links.loading || !links.online}
              onClick={() => void links.refresh()}
            >
              Refresh Links
            </Button>
          )}
        </footer>
        </div>
      </DialogContent>
    </Dialog>
  );
}
