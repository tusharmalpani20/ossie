import type { CaptureEditorHint, DocumentBlockPlacement } from '@ossie/shared';
import { prepareDocumentCaptureHint, type DocumentCaptureHandoffScope } from './document-capture-handoff';
import { ApiError } from './api';
import { readSavedCaptureContent, type SavedCaptureReadDependencies } from './saved-capture-read';
export type DocumentCaptureReadDependencies = SavedCaptureReadDependencies;
/** Freeze scope and neighbors before the shared saved-state read; never relocate the original gap. */
export async function readDocumentCaptureHint(scope: DocumentCaptureHandoffScope, placement: DocumentBlockPlacement, signal: AbortSignal,
 dependencies: DocumentCaptureReadDependencies = {}): Promise<CaptureEditorHint> {
 const frozenScope = { ...scope }, frozenPlacement = { ...placement };
 const saved = await readSavedCaptureContent(frozenScope.contentId, signal, dependencies);
 if (signal.aborted) throw new ApiError('The saved position check was interrupted. Choose Capture again.', 408);
 let hint: CaptureEditorHint;
 try { hint = prepareDocumentCaptureHint(frozenScope, frozenPlacement, saved); }
 catch { throw new ApiError('The saved capture position could not be confirmed. Review the Document and choose Capture again.'); }
 if (signal.aborted) throw new ApiError('The saved position check was interrupted. Choose Capture again.', 408);
 return hint;
}
