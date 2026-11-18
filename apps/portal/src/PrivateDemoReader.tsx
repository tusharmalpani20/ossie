import { useRef } from "react";
import type { AppearanceChoice, DemoDraft, DemoPublication } from "@ossie/shared";
import { IconButton } from "@ossie/ui/components/icon-button";
import { BackActionIcon } from "@ossie/ui/components/ossie-action-icons";
import { Button } from "@ossie/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@ossie/ui/components/dialog";
import { Brand } from "./Entry";
import { DemoPlayback } from "./DemoPlayback";
import { PublicationAppearanceScope, usePublicationAppearanceScope } from "./PublicationAppearanceScope";
import { usePublicationAppearance, type PublicationAppearanceState } from "./usePublicationAppearance";
import "./private-demo-reader.css";

type Props = {
  contentId: string;
  projectId: string;
  draft: DemoDraft;
  context: "review" | "publication" | "history" | "draft-preview";
  initialNodeId?: string;
  sourceRevision?: number;
  internalAppearance?: AppearanceChoice | null;
  publication?: DemoPublication;
  onClose(): void;
  onAccessLost(): void;
  onFailure(reason: unknown): Promise<boolean>;
  finalFocus(): HTMLElement | null;
  returnLabel?: string;
};

/** Current Organization presentation is independent of the fixed saved content. */
export function PrivateDemoReader(props: Props) {
  const appearance = usePublicationAppearance({ contentId: props.contentId, projectId: props.projectId,
    kind: "demo", active: props.context === "publication" || props.context === "review", canRead: true, onAccessLost: props.onAccessLost });
  return <PublicationAppearanceScope choice={appearance.choice ?? props.internalAppearance ?? null}>
    <ReaderDialog {...props} appearance={appearance} />
  </PublicationAppearanceScope>;
}

function ReaderDialog(props: Props & { appearance: PublicationAppearanceState }) {
  const popup = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const scope = usePublicationAppearanceScope();
  const ready = props.context === "history" || props.context === "draft-preview" || props.appearance.choice !== null;
  const snapshot = useRef({ draft: props.draft, version: 0 });
  if (snapshot.current.draft !== props.draft) snapshot.current = { draft: props.draft, version: snapshot.current.version + 1 };
  const snapshotKey = `${props.contentId}:${props.context}:${props.publication?.id ?? "review"}:${snapshot.current.version}`;
  const labels = { publication: "Private published copy", history: "Historical Draft", "draft-preview": "Private saved Draft", review: "Private saved Demo review" };
  const label = labels[props.context];
  return <Dialog open onOpenChange={open => { if (!open) props.onClose(); }}>
    <DialogContent {...scope} ref={popup} className="private-demo-reader-frame" showCloseButton={false}
      initialFocus={heading} finalFocus={props.finalFocus}>
      <DialogTitle className="sr-only">{label}</DialogTitle>
      <DialogDescription className="sr-only">Browse the fixed saved Demo with Guides, Previous, Skip and Chapter navigation. Only an explicit Finish action completes the journey. Return to the publication review without editing content.</DialogDescription>
      <header className="private-demo-reader-header"><Brand /><IconButton label={props.returnLabel ?? "Back to review"} variant="neutral" onClick={props.onClose}><BackActionIcon /></IconButton></header>
      <div className="private-demo-reader-body">
        <section className="private-demo-reader-context">
          <h2 ref={heading} tabIndex={-1}>{label}</h2>
          {props.publication && props.appearance.phase !== "denied" && <p>Published {new Date(props.publication.publishedAt).toLocaleString()} by {props.publication.publishedBy.name} · saved revision {props.publication.source.revision}.</p>}
          {props.sourceRevision !== undefined && <p>Saved revision {props.sourceRevision}</p>}
          <p>Private preview · No public views are counted.</p>
        </section>
        {!ready ? <section className="private-demo-reader-appearance" aria-busy={props.appearance.phase === "loading"}>
          {props.appearance.phase === "failed" ? <><p className="form-error" role="alert">{props.appearance.error}</p>
            <Button variant="neutral" onClick={props.appearance.retry}>Retry publication appearance</Button></>
            : props.appearance.phase === "denied" ? <p role="status">This Demo is unavailable.</p>
            : <p role="status">Loading current publication appearance…</p>}
        </section> : <>
          {props.appearance.fontPhase === "loading" && <p role="status">Loading publication fonts…</p>}
          {props.appearance.fontPhase === "failed" && <div role="alert">
            <p>{props.appearance.fontError}</p><Button variant="neutral" onClick={() => void props.appearance.retryFonts()}>Retry publication fonts</Button>
          </div>}
        </>}
        {/* Preserve the journey during current-appearance reads. Portalled
            dropdowns suspend through verified because hidden cannot hide them. */}
        <div hidden={!ready}>
          <div className="demo-private-preview private-demo-reader-player">
            <DemoPlayback focusedPreview draft={props.draft} projectId={props.projectId} snapshotKey={snapshotKey}
              verified={ready} context={props.context === "publication" ? "publication" : props.context === "history" ? undefined : "review"}
              historical={props.context === "history"} initialNodeId={props.initialNodeId} closeLabel={props.returnLabel ?? "Back to review"}
              onClose={props.onClose} onFailure={props.onFailure} />
          </div>
        </div>
      </div>
    </DialogContent>
  </Dialog>;
}
