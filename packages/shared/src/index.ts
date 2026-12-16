import { ulid } from "ulid";
export * from "./draft-types";
export { draftBodyToMarkdown, draftBodyIsEmpty } from "./draft-body-markdown";
export { documentStepImageDescription } from "./document-step-image-description";
export { documentBlockPlacement, moveDocumentBlock, DocumentMoveConflict, type DocumentBlockPlacement, type DocumentBlockMove } from "./document-ordering";
export { documentSectionPlacement, moveDocumentSection, type DocumentSectionPlacement, type DocumentSectionMove } from "./document-section-ordering";
export { createDocumentSection, removeDocumentSection, restoreDocumentSection, documentSectionRecords, type DocumentSectionRecord } from "./document-section-lifecycle";
export { createDocumentText, removeDocumentText, restoreDocumentText, documentTextRecords, type DocumentTextRecord } from "./document-text-lifecycle";
export { getDocumentBody, insertDocumentText, type DocumentTextAnchor } from "./draft-body-editing";
export { draftBodyLink, materializeDraftBody, DRAFT_BODY_MAX_CHARACTERS, DRAFT_BODY_MAX_NODES, DRAFT_BODY_MAX_DEPTH } from "./draft-body-validation";
export { ActorDraftUndo, createDraftUndoDeleteFilter, editDraftLabel, getDraftLabel, draftLabelAllowsEmpty, draftLabelMaximum, type DraftLabelPath } from "./draft-editing";
export { editDocumentStepSource } from "./document-step-source";
export { editDocumentMetadata } from "./document-metadata-editing";
export { validateDocumentMetadata, validateDraftCover, validateDocumentIcon } from "./draft-validation";
export { draftSource as validateDraftSourceUrl } from "./draft-validation";
export { getDraftGuideAppearanceMap, getDraftGuideAppearance, editDraftGuideAppearance } from './demo-guide-appearance';
export { buildBlankDraft, buildCaptureDraft, decodeDraft, DraftValidationError, DRAFT_MAX_ACTIONS, DRAFT_MAX_STATE_BYTES, DRAFT_MAX_CANONICAL_BYTES } from "./draft";

export { prepareDocumentCaptureInsertion, prepareDemoCaptureInsertion, type DocumentCaptureInsertion, type DemoCaptureInsertion } from './capture-draft-insertion';
export { validateCaptureBatchSource, type CaptureBatchSource } from './capture-batch-source';
export { prepareCaptureBatchInverse } from './capture-batch-inverse';
export { canonicalCaptureBatchProposal, type CaptureBatchProposal, type CaptureBatchOperation } from './capture-batch-operations';

export type OssieId = string;

/** IDs can be created before a captured item is persisted. */
export function createId(): OssieId {
  return ulid();
}
export * from "./document-history";
export * from "./demo-history";
export * from "./demo-restore";
export * from "./document-restore";

export * from "./document-annotations";

export * from "./document-redactions";

export * from "./document-replacements";

export * from "./document-removals";

export * from "./document-attachments";

export * from "./document-annotation-history";

export * from "./document-replacement-history";

export * from "./document-removal-history";

export * from "./document-attachment-history";

export * from "./document-redaction-history";

export * from "./document-step-lifecycle";
export * from "./document-step-operations";

export * from "./document-callout-lifecycle";
export * from "./document-callout-operations";

export * from "./document-header-lifecycle";
export * from "./document-header-operations";

export * from "./document-divider-lifecycle";
export * from "./document-divider-operations";

export * from "./document-gif-lifecycle";
export * from "./document-gif-operations";

export * from "./document-text-operations";
export * from './document-section-operations';
export * from './document-section-ownership';

export * from "./demo-screen-lifecycle";
export * from "./demo-screen-operations";
export { validateDemoScreenInput } from './draft-validation';
export * from './demo-chapter-lifecycle';
export * from './demo-chapter-operations';
export {validateDemoChapterInput} from './draft-validation';
export * from './demo-screen-move-operations';
export * from './demo-screen-moves';
export * from './demo-navigation';

export * from './demo-chapter-move-operations';
export * from './demo-chapter-moves';
export * from './demo-guide-position';

export * from './demo-guide-destination';
export * from './demo-guide-destination-operations';

export * from "./demo-guide-body";

export * from './demo-guide-operations';
export * from './demo-guide-lifecycle';

export * from "./demo-screen-duplication";

export * from './demo-screen-replacement';

export * from './demo-screen-replacement-operations';
export * from './document-publication-readiness';
export * from './document-publication-operations';
export * from './document-link-operations';
export * from './public-link-path';
export * from './document-embed';
export * from './document-export';
export * from './document-display-geometry';
export * from './document-link-analytics';

export * from './project-document-analytics';
export * from './document-analytics-summary';
export * from './organization-appearance';

export * from './demo-publication-readiness';
export * from './publication-appearance';
export * from './demo-publication-operations';
export * from './demo-link-operations';
export * from './demo-link-analytics';
export * from './demo-embed';

export * from './project-analytics';
export * from './demo-analytics-summary';
export * from './project-link-targets';

export * from './project-shared-links';

export * from './content-lifecycle';
export * from './content-lifecycle-receipt';
export * from './content-lifecycle-result';
export * from './content-recovery';

export { validateCaptureDestination, type CaptureDestination } from './capture-destination';
export * from './capture-destination-collection';
export { describeCaptureGap, type CaptureGapReview, type CaptureGapNeighbor } from './capture-gap-review';

export * from './capture-destination-review';
export * from './capture-destination-choices';

export * from './capture-finish-review';
export * from './document-block-duplication';
export * from './draft-duplication';
export * from './content-duplication';

export {createDemoCta,removeDemoCta,restoreDemoCta,demoCtaRecords,initialDemoCta,canonicalInitialDemoCta,validateDemoCtaInput} from './demo-cta-lifecycle';
export {validateDemoCtaRect,validateDemoHighlightRect} from './draft-validation';

export * from './demo-cta-operations';

export * from './demo-cta-save';
export * from './demo-cta-save-operations';
export * from './demo-highlight-model';
export * from './demo-highlight-lifecycle';
export * from './demo-highlight-operations';
export * from './demo-highlight-save';
export * from './demo-highlight-save-operations';

export * from './demo-text-note-model';

export * from "./draft-body-canonical";

export * from './demo-text-note-lifecycle';
export * from './demo-text-note-operations';
export * from './demo-text-note-save';
export * from './demo-text-note-save-operations';
export {getDemoTextNoteBody} from './demo-text-note-editing';
export {getDemoBody} from './demo-body-editing';
export {validateRecentContents,type RecentContent,type RecentContents} from './recent-content';
export {validateOrganizationOverview,type OrganizationOverview,type OrganizationOverviewRecent} from './organization-overview';
export {validateProjectOverview,type ProjectOverview,type ProjectOverviewWork,type ProjectOverviewExpiringLink,type ProjectOverviewWorkflow} from './project-overview';

export { editDraftCover } from "./draft-cover-editing";
export { editDocumentIcon } from "./document-icon-editing";
export { validateDemoCardInput, initialDemoCard, canonicalInitialDemoCard, createDemoCardNative, materializeDemoCardScreen, type DemoCardKind, type DemoCardActionInput, type DemoCardInput, type DemoCardScreen } from './demo-card-model';
export { canonicalCaptureRedactionProposal, validateCaptureRedactionProposal, validateCaptureRedactionOperation, type CaptureRedactionProposal, type CaptureRedactionOperation, type CaptureRedactionScope } from './capture-redactions';
export { setDemoScreenCrop, restoreDemoScreenCrop, demoCropAffectedOverlays, demoCropTransitionValid } from './demo-screen-crop';
export { intersectDemoCropRectangle } from './demo-crop-presentation';
export { canonicalDemoScreenCropProposal, validateDemoScreenCropOperation, type DemoScreenCropProposal, type DemoScreenCropOperation, type DemoScreenCropStatus, type DemoScreenCropOutcome } from './demo-screen-crop-operations';
export { validateCaptureEditorHint, parseCaptureEditorHint, validateDemoCaptureEditorHint, parseDemoCaptureEditorHint, validateAnyCaptureEditorHint,
  type CaptureEditorHint, type DemoCaptureEditorHint, type AnyCaptureEditorHint, type CaptureEditorHintScope } from './capture-editor-hint';

export { STEP_SCREENSHOT_CAPTURE_HINT_ATTRIBUTE, validateStepScreenshotCaptureTarget, validateStepScreenshotCaptureHint,
  parseStepScreenshotCaptureHint, validateStepScreenshotCaptureReturn, parseStepScreenshotCaptureReturn,
  type StepScreenshotCaptureTarget, type StepScreenshotCaptureHint, type StepScreenshotCaptureScope,
  type StepScreenshotCaptureReturn, type StepScreenshotCaptureReturnScope, validateStepScreenshotCaptureOperation,
  type StepScreenshotCaptureOperation, type StepScreenshotCaptureOperationScope,
  validateStepScreenshotCaptureAttachmentDestination, type StepScreenshotCaptureAttachmentDestination } from './step-screenshot-capture';
export { validateScopedSearchResult, SCOPED_SEARCH_MAX_QUERY, type ScopedSearchItem, type ScopedSearchResult } from './scoped-search';

export type {ProjectOverviewPublishedGuide} from "./project-overview-workflow";
export * from "./project-roles";
