import type { DemoCaptureEditorHint, DemoScreenPlacement } from '@ossie/shared';
import { prepareDemoCaptureHint, type DemoCaptureHandoffScope } from './demo-capture-handoff';
import { ApiError } from './api';
import { readSavedCaptureContent, type SavedCaptureReadDependencies } from './saved-capture-read';
export type DemoCaptureReadDependencies = SavedCaptureReadDependencies;
/** Freeze scope and neighbors before the shared saved-state read; never relocate the original gap. */
export async function readDemoCaptureHint(scope: DemoCaptureHandoffScope, placement: DemoScreenPlacement, signal: AbortSignal,
 dependencies: DemoCaptureReadDependencies = {}): Promise<DemoCaptureEditorHint> {
 const frozenScope = { ...scope }, frozenPlacement = { ...placement };
 const saved = await readSavedCaptureContent(frozenScope.contentId, signal, dependencies);
 if (signal.aborted) throw new ApiError('The saved position check was interrupted. Choose Capture again.', 408);
 let hint: DemoCaptureEditorHint;
 try { hint = prepareDemoCaptureHint(frozenScope, frozenPlacement, saved); }
 catch { throw new ApiError('The saved capture position could not be confirmed. Review the Demo and choose Capture again.'); }
 if (signal.aborted) throw new ApiError('The saved position check was interrupted. Choose Capture again.', 408);
 return hint;
}
