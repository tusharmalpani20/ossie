import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { validateDocumentLinkRenameProposal, validateDemoLinkRenameProposal, type DocumentLink, type DemoLink } from "@ossie/shared";
import { IconButton } from "@ossie/ui/components/icon-button";
import { ArrowLeft, RefreshCw, Save } from "lucide-react";
import { DialogTitle, DialogDescription } from "@ossie/ui/components/dialog";
import { Field, fieldDescription } from "@ossie/ui/components/field";
import { Input } from "@ossie/ui/components/input";
import type { useDocumentLinks } from "./useDocumentLinks";
import type { useDemoLinks } from "./useDemoLinks";

type Props = {
  link: DocumentLink | DemoLink;
  links: ReturnType<typeof useDocumentLinks> | ReturnType<typeof useDemoLinks>;
  onBack(): void;
};
/** A fresh list never silently upgrades the revision of a human's reviewed rename. */
export function ContentLinkRenamePanel({ link, links, onBack }: Props) {
  const [reviewed, setReviewed] = useState(() => structuredClone(link));
  const [name, setName] = useState(link.name), [error, setError] = useState("");
  const [needsReview, setNeedsReview] = useState(false), [adoptReview, setAdoptReview] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null), input = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const { view } = links;
  const [started, setStarted] = useState(() => links.busy && view.proposal?.action === "rename" && view.proposal.value.linkId === link.id);
  const phase = started ? view.phase : "idle";
  const current = links.review?.links.find(item => item.id === link.id);
  const receipt = phase === "confirmed" && view.operation?.action === "rename" && view.operation.link.id === link.id ? view.operation.link : null;
  const stale = !links.currentVerified || !current || current.revision !== reviewed.revision || current.name !== reviewed.name;
  useEffect(() => {
    if (!adoptReview || links.loading) return;
    setAdoptReview(false);
    if (links.currentVerified && !links.loading && current) {
      setReviewed(structuredClone(current));
      setNeedsReview(false);
      links.dismiss();
    }
  }, [adoptReview, links.loading, links.currentVerified, current]);
  useLayoutEffect(() => {
    if (phase === "pending" || phase === "unknown" || receipt || phase === "failed") heading.current?.focus();
    else input.current?.focus();
  }, [phase, receipt]);
  const submit = async () => {
    let proposal;
    try {
      const validate = link.kind === "document" ? validateDocumentLinkRenameProposal : validateDemoLinkRenameProposal;
      proposal = validate({ linkId: reviewed.id, revision: reviewed.revision, name });
    } catch {
      setError("Enter a valid Link name between 1 and 255 characters.");
      input.current?.focus();
      return;
    }
    if (links.busy || !links.canManage || !links.online || links.loading || stale || needsReview || name === reviewed.name || receipt) return;
    setError("");
    // Any definite rejection or absent outcome requires another authoritative review.
    setNeedsReview(true);
    setStarted(true);
    await links.rename(proposal);
  };
  const reviewCurrent = async () => {
    await links.refresh();
    if (alive.current) setAdoptReview(true);
  };
  const readOnly = !!links.review && (!links.review.canManage || view.managementDenied);
  return <>
    <div className="document-share-body document-share-rename-body">
      <DialogTitle ref={heading} tabIndex={-1}>{receipt ? "Link name updated" : phase === "pending" ? "Saving Link name" : phase === "unknown" ? "Link name not confirmed" : phase === "failed" ? "Couldn’t rename Link" : "Rename Link"}</DialogTitle>
      <DialogDescription>Only your team sees this name.</DialogDescription>
      <form id="content-link-rename" className="document-share-form" onSubmit={event => { event.preventDefault(); void submit(); }}>
        <Field id="content-link-rename-name" label="Link name" error={error}>
          <Input id="content-link-rename-name" ref={input} value={name} required maxLength={255} disabled={links.busy || readOnly || !!receipt}
            aria-invalid={!!error} aria-describedby={fieldDescription("content-link-rename-name", undefined, error)}
            onChange={event => { setName(event.target.value); setError(""); }} />
        </Field>
      </form>
      {links.busy && <section className="document-share-notice" role="status"><strong>{phase === "unknown" ? "Check before another action" : "Saving your change…"}</strong><p>{phase === "unknown" ? "The save may have completed. Check its status before trying again." : "Waiting for confirmation."}</p></section>}
      {(view.error || links.error) && <p className="form-error" role="alert">{view.error || links.error}</p>}
      {links.loading && <p role="status" aria-busy="true">Refreshing Link…</p>}
      {!links.online && <p className="content-note">Reconnect to review, rename or check this Link.</p>}
      {readOnly && <p className="content-note">Read-only. A Project Owner, Project Admin or Organization Admin can rename Links. Your proposed name is retained.</p>}
      {!receipt && !links.busy && (needsReview || stale) && <section className="document-share-notice">
        <p>Refresh this Link before saving. Your entered name is kept.</p>
        <IconButton label="Refresh current Link" variant="neutral" disabled={!links.online || links.loading || view.tombstoned} onClick={() => void reviewCurrent()}><RefreshCw /></IconButton>
      </section>}
      {receipt && <section className="document-share-notice" role="status">
        <strong>Name saved: {receipt.name}</strong>
        <p>The Link address stays the same.</p>
      </section>}
    </div>
    <footer className="document-share-footer">
      <IconButton label={receipt ? "Done" : "Cancel"} variant="neutral" disabled={links.busy} onClick={onBack}><ArrowLeft /></IconButton>
      {phase === "unknown" ? <IconButton label="Check Link status" disabled={!links.online} onClick={() => void links.check()}><RefreshCw /></IconButton>
        : phase === "pending" ? <IconButton label="Saving…" disabled><Save /></IconButton>
        : !receipt && <IconButton label={phase === "failed" ? "Retry save" : "Save"} type="submit" form="content-link-rename" disabled={!links.canManage || !links.online || links.loading || stale || needsReview || name === reviewed.name}><Save /></IconButton>}
      {receipt && <IconButton label="Refresh Links" variant="neutral" disabled={!links.online || links.loading} onClick={() => void links.refresh()}><RefreshCw /></IconButton>}
    </footer>
  </>;
}
