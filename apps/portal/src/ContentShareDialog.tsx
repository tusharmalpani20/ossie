import { Plus } from "lucide-react";
import { publishedVersionLabel } from "./published-version-label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ossie/ui/components/select";
import { PreviewActionIcon } from "@ossie/ui/components/ossie-action-icons";
import { LinkExpiryField } from './LinkExpiryField';
import { linkSlugConflictMessage } from "./link-operation-controller";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from "react";
import {
  validateDocumentLinkCreateProposal,
  validateDemoLinkCreateProposal,
  type DemoLink,
  type DemoPublication,
  type DocumentLink,
  type DocumentPublication,
} from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import { IconButton } from "@ossie/ui/components/icon-button";
import { BackActionIcon, DuplicateActionIcon, EditActionIcon, AnalyticsActionIcon, ShareActionIcon, RefreshAnalyticsIcon, CancelChangesActionIcon, DeleteActionIcon } from "@ossie/ui/components/ossie-action-icons";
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
/** Documents use labelled icon controls; Demo keeps its existing text actions. */
function ShareDialogAction({ documentMode, label, icon, ...props }: Omit<ComponentProps<typeof Button>, "children"> & {
  documentMode: boolean; label: string; icon: ReactNode;
}) {
  return documentMode ? <IconButton label={label} {...props}>{icon}</IconButton> : <Button {...props}>{label}</Button>;
}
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
  onPreviewPublication?(id: string): void;
  publicationPreviewError?: string;
  publicationPreviewLoading?: boolean;
  finalFocus: () => HTMLElement | null;
};
export type ContentShareDialogProps = ContentShareDialogCommonProps & (
  | { contentKind: "document"; publication?: DocumentPublication; links: ReturnType<typeof useDocumentLinks> }
  | { contentKind: "demo"; publication?: DemoPublication; links: ReturnType<typeof useDemoLinks> }
);
/** Public Links address immutable copies; this flow never writes editor history. */
export function ContentShareDialog(props: ContentShareDialogProps) {
  const documentMode = props.contentKind === "document";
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
  const defaultEntryApplied = useRef<string | null>(null);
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
    defaultEntryApplied.current = null;
    setEntryPublication(null);
    setEntryError("");
    setSelected(null);
    setCopy("");
    setCopying(false);
    copySequence.current++;
  }, [props.contentId, props.projectId, props.contentKind, props.initialLinkId]);
  useEffect(() => {
    if (!documentMode || !props.open || !review || !links.currentVerified || links.loading || busy || defaultEntryApplied.current === entryKey) return;
    defaultEntryApplied.current = entryKey;
    if (review.links.length && !props.initialLinkId) setShowForm(false);
  }, [documentMode, props.open, review, links.currentVerified, links.loading, busy, entryKey, props.initialLinkId]);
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
  const copyUrl = async (value = url) => {
    if (!value || copying) return;
    const attempt = ++copySequence.current;
    setCopy("");
    setCopying(true);
    try {
      await navigator.clipboard.writeText(value);
      if (copySequence.current === attempt) setCopy("Copied to clipboard.");
    } catch {
      if (copySequence.current === attempt)
        setCopy(
          "Copy was not allowed. Try again or open the link and copy its address.",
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
  const createFocus = useRef(false);
  useLayoutEffect(() => {
    if (showForm && createFocus.current) { createFocus.current = false; nameInput.current?.focus(); }
  }, [showForm]);
  function startAnotherLink() {
    createFocus.current = true;
    setShowForm(true); setSelected(null); setName('');
    const base = suggestedLinkSlug(target?.title ?? 'public-link');
    const taken = new Set(review?.links.map(link => link.path.linkSlug));
    let candidate = base;
    for (let suffix = 2; taken.has(candidate); suffix++) {
      const ending = `-${suffix}`;
      candidate = `${base.slice(0, 63 - ending.length).replace(/-+$/, '')}${ending}`;
    }
    setSlug(candidate);
    setExpiry(''); links.dismiss();
  }
  const analyticsAction = !revoke && <ShareDialogAction documentMode={documentMode} label={`View ${contentLabel} analytics`} icon={<AnalyticsActionIcon />} variant="neutral" disabled={busy || !links.currentVerified}
            onClick={() => {
              props.onClose();
              if (props.onAnalytics) { props.onAnalytics(); return; }
              navigate(`/projects/${props.projectId}?${new URLSearchParams({ view: "analytics", contentId: props.contentId, analyticsKind: props.contentKind })}`);
            }}/>;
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
        className={`document-share-dialog${documentMode ? " document-share-compact" : ""}`}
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
        <header className="document-share-header">
          {(!rename && !activeDuplicate || view.accessDenied) && <DialogTitle ref={heading} tabIndex={-1}>
            {title}
          </DialogTitle>}
          {(!rename && !activeDuplicate || view.accessDenied) && <DialogDescription className={documentMode && !revoke ? "sr-only" : undefined}>
            {revoke
              ? "After confirmation, readers and embeds using this Link become unavailable. Other Links and the published copy remain."
              : documentMode ? "Share a link, embed on a website, or download a file."
              : tab === "export" ? "Download an immutable Publication or an explicitly reviewed saved Draft. Prepare the file, then choose Download."
              : "Share one immutable published copy. Draft edits and later publications do not change existing Links."}
          </DialogDescription>}
        </header>
        <div className="document-share-body">
          {!documentMode && analyticsAction}
          <Tabs value={tab} onValueChange={value => { if (!busy && !revoke && value) setTab(String(value)); }}>
            <div className="document-share-choice-toolbar">
            <TabsList aria-label="Share options" className="document-share-tabs">
              <TabsTrigger value="link" disabled={busy || !!revoke}>Link</TabsTrigger>
              <TabsTrigger value="embed" disabled={busy || !!revoke}>Embed</TabsTrigger>
              {props.contentKind === "document" && <TabsTrigger value="export" disabled={busy || !!revoke}>Download</TabsTrigger>}
            </TabsList>
            {documentMode && analyticsAction}
            </div>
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
                  <p hidden={documentMode}>Published {new Date(target.publishedAt).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })}</p>
                  {documentMode && review ? <div className="publication-version-picker">
                    <label htmlFor="share-publication-version">Published version</label>
                    <div><Select value={publicationId} onValueChange={value => setPublicationId(String(value))} disabled={busy || props.publicationPreviewLoading}>
                      <SelectTrigger id="share-publication-version"><SelectValue>{publishedVersionLabel(target.publishedAt, target.id === review.publication?.id)}</SelectValue></SelectTrigger>
                      <SelectContent>{selection.candidates.map(p => <SelectItem key={p.id} value={p.id}>{publishedVersionLabel(p.publishedAt, p.id === review.publication?.id)} · {p.publishedBy.name}</SelectItem>)}</SelectContent>
                    </Select>{props.onPreviewPublication && <IconButton label="Preview selected published version" variant="neutral" disabled={busy || props.publicationPreviewLoading} onClick={() => props.onPreviewPublication?.(target.id)}><PreviewActionIcon /></IconButton>}</div>
                  </div> : review && selection.candidates.length > 1 && (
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
                  {props.publicationPreviewLoading && <p role="status">Loading published version…</p>}
                  {props.publicationPreviewError && <p role="alert" className="form-error">{props.publicationPreviewError}</p>}
                </section>
              )}
              {!documentMode && displayed && url && !showForm && !revoke && (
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
              {documentMode && displayed && url && !showForm && !revoke && !review?.links.some(link => link.id === displayed.id) && <section className="document-share-publication">
                <strong>{displayed.name}</strong><p>Link created. Refresh to check its current status.</p>
                <IconButton label={`Copy Link: ${displayed.name}`} variant="neutral" disabled={copying} onClick={() => void copyUrl()}><CopyLinkIcon /></IconButton>
                {copy && <p role="status">{copy}</p>}
              </section>}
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
              {review && !revoke && (!documentMode || !showForm) && (
                <section className="document-share-list">
                  {!!review.links.length && <div className="document-share-list-heading"><h2>Links</h2>
                    {documentMode && !showForm && <IconButton label="Create another Link" variant="neutral" disabled={busy || !links.canManage || !links.online} onClick={startAnotherLink}>
                      <Plus aria-hidden="true" />
                    </IconButton>}
                  </div>}
                  {documentMode && copy && <p role="status">{copy}</p>}
                  {review.links.map((link) => (
                    <article key={link.id} className={`document-share-row${documentMode ? " document-share-row-compact" : ""}`}>
                      <div className="document-share-row-details">
                      <strong>{link.name}</strong>
                      {documentMode ? <p>{links.currentVerified && !links.busy ? status(link) : `Last confirmed: ${status(link)}`}
                        {link.expiresAt ? ` · Expires ${timestamp(link.expiresAt)}` : ' · No expiry'}
                        <span className="document-share-row-version">{publishedVersionLabel(review.publications.find(p => p.id === link.publicationId)!.publishedAt, false)}</span></p> : <>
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
                      </>}
                      </div>
                      <div className="document-share-actions document-share-row-actions">
                        <ShareDialogAction documentMode={documentMode} label={documentMode ? `View analytics: ${link.name}` : 'View analytics'} icon={<AnalyticsActionIcon />} variant="neutral" disabled={busy || !links.currentVerified}
                          onClick={() => {
                            props.onClose();
                            if (props.onAnalytics) { props.onAnalytics(link.id); return; }
                            const params=shareLinkAnalyticsParams({contentId:props.contentId,linkId:link.id,kind:props.contentKind});
                            navigate(`/projects/${props.projectId}?${params}`);
                          }} />
                        {documentMode ? <>
                          <IconButton label={`Copy Link: ${link.name}`} variant="neutral" disabled={busy || copying} onClick={() => void copyUrl(linkUrl(review.publicBaseUrl, link))}><CopyLinkIcon /></IconButton>
                          <IconButton label={`Open Link: ${link.name}`} variant="neutral" disabled={busy} onClick={() => window.open(linkUrl(review.publicBaseUrl, link), '_blank', 'noopener,noreferrer')}><OpenLinkIcon /></IconButton>
                        </> : <Button variant="neutral" disabled={busy} onClick={() => selectLink(link)}>View / Copy Link</Button>}
                        <ShareDialogAction documentMode={documentMode} label={documentMode ? `Duplicate Link: ${link.name}` : 'Duplicate'} icon={<DuplicateActionIcon />} id={`content-link-duplicate-${link.id}`} variant="neutral" disabled={!links.canManage || busy || !links.online}
                          onClick={event => {
                            if (isBusy() || !review) return;
                            const published = review.publications.find(item => item.id === link.publicationId);
                            if (!published) return;
                            duplicateInvoker.current = event.currentTarget;
                            setRename(null); setRevoke(null);
                            setDuplicate({ link: structuredClone(link), publication: structuredClone(published), url: linkUrl(review.publicBaseUrl, link) });
                          }} />
                        <ShareDialogAction documentMode={documentMode} label={documentMode ? `Rename Link: ${link.name}` : 'Rename…'} icon={<EditActionIcon />} id={`content-link-rename-${link.id}`} variant="neutral" disabled={!links.canManage || busy || !links.online}
                          onClick={event => {
                            renameInvoker.current = event.currentTarget;
                            setRename(structuredClone(link));
                            links.dismiss();
                          }} />
                        {!link.revokedAt && (
                          <ShareDialogAction documentMode={documentMode} label={documentMode ? `Revoke Link: ${link.name}` : 'Revoke…'} icon={<DeleteActionIcon />}
                            variant="neutral" disabled={!links.canManage || busy || !links.online}
                            onClick={() => {
                              setRevoke(structuredClone(link));
                              links.dismiss();
                            }}
                          />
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
                  <div className="document-share-form-heading">
                    <div className="document-share-list-heading"><h2>{review.links.length ? "Create another Link" : "Create a Link"}</h2>
                    {documentMode && !!review.links.length && <IconButton label="Back to links" variant="neutral" disabled={busy} onClick={() => setShowForm(false)}><BackActionIcon /></IconButton>}
                    </div>
                    {target && <p className="document-share-public-access">Anyone with the link can view this {contentLabel.toLowerCase()}.</p>}
                  </div>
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
                      <div className="document-share-address-group">
                      <Field
                        id="document-share-slug"
                        label="Link address"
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
                      </div>
                      <LinkExpiryField key={`${entryKey}:${showForm}`} value={expiry} onChange={setExpiry} disabled={!links.canManage || busy} error={errors.expiry} inputRef={expiryInput} />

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
          {documentMode && tab !== "export" && !busy && !view.accessDenied && (
            <ShareDialogAction documentMode label="Refresh Links" icon={<RefreshAnalyticsIcon />} variant="neutral"
              disabled={links.loading || !links.online} onClick={() => void links.refresh()} />
          )}
          {tab === "link" && (view.phase === "unknown" ? (
            <ShareDialogAction documentMode={documentMode} label="Check Link status" icon={<RefreshAnalyticsIcon />}
              disabled={!links.online} onClick={() => void links.check()} />
          ) : view.phase === "pending" ? (
            <ShareDialogAction documentMode={documentMode} disabled icon={<RefreshAnalyticsIcon />}
              label={view.proposal?.action === "revoke" ? "Revoking…" : view.proposal?.action === "rename" ? "Saving…" : "Creating…"} />
          ) : revoke ? (
            <>
              <ShareDialogAction documentMode={documentMode} label="Cancel" icon={<CancelChangesActionIcon />}
                variant="neutral" onClick={() => setRevoke(null)} />
              <ShareDialogAction documentMode={documentMode} label="Revoke Link" icon={<DeleteActionIcon />} variant="danger"
                disabled={!reviewedRevoke || !links.canManage || !links.online}
                onClick={() => void links.revoke({ linkId: revoke.id, revision: revoke.revision })} />
            </>
          ) : !review?.canManage ? null : showForm ? (
            <ShareDialogAction documentMode={documentMode} label={documentMode ? "Create Link" : "Create Link ↗"} icon={<ShareActionIcon />}
              type="submit" form="document-share-create" disabled={!target || !links.canManage || !links.online} />
          ) : documentMode && review.links.length ? null : (
            <ShareDialogAction documentMode={documentMode} label="Create another Link" icon={<ShareActionIcon />}
              disabled={!links.canManage} onClick={startAnotherLink} />
          ))}
          {!documentMode && tab !== "export" && !busy && !view.accessDenied && (
            <Button variant="neutral" disabled={links.loading || !links.online} onClick={() => void links.refresh()}>Refresh Links</Button>
          )}
        </footer>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function CopyLinkIcon() {
  return <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 8V3H3v14h5"/></svg>;
}
function OpenLinkIcon() {
  return <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 3h7v7M21 3 10 14M10 3H3v18h18v-7"/></svg>;
}
