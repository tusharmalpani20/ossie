import { Button } from '@ossie/ui/components/button';
import { useDraftReconnectFocus } from './draft-reconnect-focus';
import type { useDraftCollaboration } from './useDraftCollaboration';
import type { DraftCollaborationView } from './draft-collaboration-view';
type Collaboration = ReturnType<typeof useDraftCollaboration>;
/** Common editor pause guard; local proposal guards remain with their owners. */
export function demoEditorActionPending(view:DraftCollaborationView,lifecycleOpen:boolean):boolean {
  return lifecycleOpen || view.captureBatch.pending || view.captureBatch.unknown || view.demoTextNoteSave.pending || view.demoTextNoteSave.unknown || view.demoTextNote.pending || view.demoTextNote.unknown || view.demoHighlight.pending || view.demoHighlight.unknown || view.demoHighlightSave.pending || view.demoHighlightSave.unknown || view.demoCtaSave.pending || view.demoCtaSave.unknown || view.demoCta.pending || view.demoCta.unknown || view.demoScreenReplacement.pending || view.demoScreenReplacement.unknown || view.demoScreenCrop.pending || view.demoScreenCrop.unknown || view.demoGuide.pending || view.demoGuide.unknown || view.demoGuideDestination.pending || view.demoGuideDestination.unknown || view.demoScreen.pending || view.demoScreen.unknown || view.demoChapter.pending || view.demoChapter.unknown || view.demoScreenMove.pending || view.demoScreenMove.unknown || view.demoChapterMove.pending || view.demoChapterMove.unknown || view.historyBusy;
}

export type DemoEditorStatusContext = {
  lifecycleOpen:boolean;
  moving:boolean;
  coverPending:boolean;
  labelProposals:boolean;
  destinationDirty:boolean;
  noteSettings:boolean;
  notePlacement:boolean;
  highlightSettings:boolean;
  highlightPlacement:boolean;
  ctaSettings:boolean;
  ctaPlacement:boolean;
  guidePlacement:boolean;
  positionDirty:boolean;
  appearanceDirty:boolean;
  hasDraft:boolean;
  cropProposal?:boolean;
  cropReview?:boolean;
};

/** Existing status priority is shared with the header's compact summary. */
export function demoEditorStatus(collaboration:DraftCollaborationView, context:DemoEditorStatusContext):string {
  const {lifecycleOpen, moving, coverPending, labelProposals, destinationDirty, noteSettings, notePlacement, highlightSettings, highlightPlacement, ctaSettings, ctaPlacement, guidePlacement, positionDirty, appearanceDirty, hasDraft, cropProposal, cropReview} = context;
  return lifecycleOpen ? "Saved Demo review open · Editing paused" : collaboration.stale ? "Draft generation changed · Local proposals retained"
    : collaboration.demoTextNoteSave.unknown ? "Text note position unverified · Check outcome"
    : collaboration.demoTextNote.unknown ? "Text note action unverified · Check outcome"
    : collaboration.demoHighlightSave.unknown ? "Highlight settings unverified · Check outcome"
    : collaboration.demoHighlight.unknown ? "Highlight action unverified · Check outcome"
    : collaboration.demoCtaSave.unknown ? "CTA settings unverified · Check outcome"
    : collaboration.demoCta.unknown ? "CTA action unverified · Check outcome"
    : collaboration.demoScreenReplacement.unknown ? "Screenshot replacement unverified · Check outcome"
    : collaboration.demoScreenCrop.unknown ? "Screenshot Crop unverified · Check outcome"
    : collaboration.demoGuide.unknown ? "Guide action unverified · Check outcome"
    : collaboration.demoGuideDestination.unknown ? "Guide destination unverified · Check outcome"
    : collaboration.demoChapterMove.unknown ? "Chapter order unverified · Check move outcome"
    : collaboration.demoScreenMove.unknown ? "Screen order unverified · Check move outcome"
    : moving ? "Draft action awaiting confirmation · Editing paused"
    : collaboration.demoTextNoteSave.error || collaboration.demoTextNote.error || collaboration.demoHighlight.error || collaboration.demoHighlightSave.error || collaboration.historyUnavailable || collaboration.demoCtaSave.error || collaboration.demoCta.error || collaboration.demoScreenReplacement.error || collaboration.demoScreenCrop.error || collaboration.demoGuide.error || collaboration.demoScreen.error || collaboration.demoChapter.error || collaboration.demoScreenMove.error || collaboration.demoChapterMove.error || collaboration.demoGuideDestination.error ? "Draft action not applied · Review before retrying"
    : cropProposal ? "Crop proposal · Not saved"
    : cropReview ? "Crop review · Not applied"
    : coverPending ? "Unapplied cover · Not saved"
    : labelProposals || collaboration.invalidLabels ? "Text needs correction · Not saved"
    : destinationDirty ? "Destination proposal · Not applied"
    : noteSettings ? "Text note position proposal · Caption autosaves separately"
    : notePlacement ? "Text note placement · Not added"
    : highlightSettings ? "Highlight settings proposal · Not saved"
    : highlightPlacement ? "Highlight placement · Not added"
    : ctaSettings ? "CTA settings proposal · Not saved"
    : ctaPlacement ? "CTA placement · Not added"
    : guidePlacement ? "Guide placement · Not added"
    : positionDirty ? "Position proposal · Not applied"
    : appearanceDirty ? "Appearance proposal · Not applied"
    : !hasDraft ? collaboration.error ? "Connection not confirmed" : "Connecting to the shared Draft…"
    : collaboration.error ? "Sync unconfirmed · Check connection"
    : !collaboration.connected ? hasDraft ? "Disconnected · Sync unconfirmed" : "Connecting…"
    : !collaboration.synced ? "Syncing Draft…" : collaboration.pending ? "Saving…" : "All changes saved";
}

type Panels = {
  guide:boolean;
  guideReview:boolean;
  deletingGuide:boolean;
  noteSettingsReview:boolean;
  noteReview:boolean;
  deletingNote:boolean;
  highlightReview:boolean;
  deletingHighlight:boolean;
  highlightSettingsReview:boolean;
  ctaReview:boolean;
  deletingCta:boolean;
  ctaSettingsReview:boolean;
  replacingScreen:boolean;
  cropReview:boolean;
};
/** A retired panel still leaves its original controller's GET-only Check reachable here. */
export function compactDemoStatus(summary: string, recovery: boolean) {
  if (recovery) return;
  if (summary === "Saving…") return summary;
  if (summary === "All changes saved") return "✓ Saved";
}

export function DemoEditorOperationStatus({collaboration,summary,panels,draggingGuide}: {collaboration:Collaboration;summary:string;panels:Panels;draggingGuide?:boolean}) {
  const initialConnection = !collaboration.draft;
  const reconnectVisible = (!collaboration.connected || !!collaboration.error || collaboration.pendingRecovery) && !collaboration.stale && (!initialConnection || !!collaboration.error);
  const rememberRetryFocus = useDraftReconnectFocus(collaboration.reconnectScope, reconnectVisible, !collaboration.stale);
  // A new status row during a drag would resize the stage and cancel its own gesture.
  const quiet = compactDemoStatus(summary, collaboration.pendingRecovery) || (draggingGuide && summary === "Position proposal · Not applied");
  return <div className={quiet && !reconnectVisible ? "sr-only" : "draft-editor-status"} role="status"><strong>{summary}</strong>
      {collaboration.pendingRecovery && <span>Changes still need server confirmation.</span>}
      {reconnectVisible && <Button variant="neutral" onClick={event => {
        rememberRetryFocus(event.currentTarget);
        collaboration.retry();
      }}>{initialConnection ? "Retry connection" : "Reconnect & check"}</Button>}
      {collaboration.demoGuideDestination.unknown && !panels.guide && <Button variant="neutral" disabled={collaboration.demoGuideDestination.pending} onClick={() => void collaboration.checkDemoGuideDestination()}>Check destination outcome</Button>}
      {collaboration.demoGuide.unknown && !panels.guideReview && !panels.deletingGuide && <Button variant="neutral" disabled={collaboration.demoGuide.pending} onClick={() => void collaboration.checkDemoGuide()}>Check Guide outcome</Button>}
      {collaboration.demoTextNoteSave.unknown && !panels.noteSettingsReview && <Button variant="neutral" disabled={collaboration.demoTextNoteSave.pending} onClick={()=>void collaboration.checkDemoTextNoteSave()}>Check Text note position outcome</Button>}
      {collaboration.demoTextNote.unknown && !panels.noteReview && !panels.deletingNote && <Button variant="neutral" disabled={collaboration.demoTextNote.pending} onClick={()=>void collaboration.checkDemoTextNote()}>Check Text note outcome</Button>}
      {collaboration.demoHighlight.unknown && !panels.highlightReview && !panels.deletingHighlight && <Button variant="neutral" disabled={collaboration.demoHighlight.pending} onClick={()=>void collaboration.checkDemoHighlight()}>Check Highlight outcome</Button>}
      {collaboration.demoHighlightSave.unknown && !panels.highlightSettingsReview && <Button variant="neutral" disabled={collaboration.demoHighlightSave.pending} onClick={()=>void collaboration.checkDemoHighlightSave()}>Check Highlight settings outcome</Button>}
      {collaboration.demoCta.unknown && !panels.ctaReview && !panels.deletingCta && <Button variant="neutral" disabled={collaboration.demoCta.pending} onClick={() => void collaboration.checkDemoCta()}>Check CTA outcome</Button>}
      {collaboration.demoCtaSave.unknown && !panels.ctaSettingsReview && <Button variant="neutral" disabled={collaboration.demoCtaSave.pending} onClick={() => void collaboration.checkDemoCtaSave()}>Check CTA settings outcome</Button>}
      {collaboration.demoScreenReplacement.unknown && !panels.replacingScreen && <Button variant="neutral" disabled={collaboration.demoScreenReplacement.pending} onClick={() => void collaboration.checkDemoScreenReplacement()}>Check replacement outcome</Button>}
      {collaboration.demoScreenCrop.unknown && !panels.cropReview && <Button variant="neutral" disabled={collaboration.demoScreenCrop.pending} onClick={() => void collaboration.checkDemoScreenCrop()}>Check Crop outcome</Button>}
      {collaboration.demoScreen.unknown && <Button variant="neutral" disabled={collaboration.demoScreen.pending} onClick={() => void collaboration.checkDemoScreen()}>Check Screen outcome</Button>}
      {collaboration.demoScreenMove.unknown && <Button variant="neutral" disabled={collaboration.demoScreenMove.pending} onClick={() => void collaboration.checkDemoScreenMove()}>Check Screen move outcome</Button>}
      {collaboration.demoChapterMove.unknown && <Button variant="neutral" disabled={collaboration.demoChapterMove.pending} onClick={() => void collaboration.checkDemoChapterMove()}>Check Chapter move outcome</Button>}
      {collaboration.demoChapter.unknown && <Button variant="neutral" disabled={collaboration.demoChapter.pending} onClick={() => void collaboration.checkDemoChapter()}>Check Chapter outcome</Button>}
    </div>;
}
