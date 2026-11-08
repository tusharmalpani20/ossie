import * as Y from 'yjs';
import { draftBodyToNative } from './draft-body-canonical';
import type { DemoScreenshotScreen, DocumentCrop } from './draft-types';
import { demoCropTransitionValid } from './demo-screen-crop';
import { validateDocumentCrop } from './document-annotations';
import { draftId, invalidDraft, materializeDemoScreen, DRAFT_MAX_ACTIONS, DRAFT_MAX_CANONICAL_BYTES } from './draft-validation';

export type DemoScreenCropProposal = {
  generation: number;
  action: 'save' | 'undo' | 'redo';
  screenId: string;
  expectedScreenDigest: string;
  crop: DocumentCrop | null;
  removeOverlayIds?: string[];
  expectedRevision: number | null;
  sourceOperationId: string | null;
  expectedOperationId: string | null;
};
export type DemoScreenCropOperation = {
  operationId: string;
  action: DemoScreenCropProposal['action'];
  screenId: string;
  beforeDigest: string;
  afterDigest: string;
  sourceOperationId: string | null;
  generation: number;
  revision: number;
  history: { before: DemoScreenshotScreen; after: DemoScreenshotScreen } | null;
};
export type DemoScreenCropStatus = Omit<import('./demo-screen-operations').DemoScreenStatus, 'operation'> & {
  operation: DemoScreenCropOperation | null;
};
export type DemoScreenCropOutcome = Omit<DemoScreenCropStatus, 'operation'> & {
  operation: DemoScreenCropOperation;
  recovered: boolean;
};
function exact(value: unknown, keys: readonly string[]): asserts value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return invalidDraft();
  const prototype = Object.getPrototypeOf(value), descriptors = Object.getOwnPropertyDescriptors(value);
  if ((prototype !== Object.prototype && prototype !== null) || Reflect.ownKeys(value).length !== keys.length
    || keys.some(key => !descriptors[key]?.enumerable || !('value' in descriptors[key]!))) return invalidDraft();
}
function uuid(value: unknown): string {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) return invalidDraft();
  return value.toLowerCase();
}
/** Full-source review owns crop and optional confirmed affected removals. Null clears the crop;
 * inverses resolve the original geometry from their retained server receipt. */
export function canonicalDemoScreenCropProposal(value: DemoScreenCropProposal & { contentId: string }): string {
  const removing=Object.hasOwn(value??{},'removeOverlayIds');
  exact(value, ['contentId', 'generation', 'action', 'screenId', 'expectedScreenDigest', 'crop', 'expectedRevision', 'sourceOperationId', 'expectedOperationId',...(removing?['removeOverlayIds']:[])]);
  if (!Number.isSafeInteger(value.generation) || value.generation < 1 || value.generation > 1e9
    || typeof value.expectedScreenDigest !== 'string' || !/^[0-9a-f]{64}$/.test(value.expectedScreenDigest)) return invalidDraft();
  const contentId = draftId(value.contentId), screenId = draftId(value.screenId);
  if (value.action === 'save' && Number.isSafeInteger(value.expectedRevision) && value.expectedRevision! >= 1
    && value.sourceOperationId === null && value.expectedOperationId === null) {
    let crop: DocumentCrop | null = null;
    if (value.crop !== null) { exact(value.crop, ['x', 'y', 'width', 'height']); crop = validateDocumentCrop(value.crop); }
    let removeOverlayIds:string[]|undefined;
    if(removing){
      snapshotPreflight(value.removeOverlayIds);
      if(!Array.isArray(value.removeOverlayIds)||value.removeOverlayIds.length>DRAFT_MAX_ACTIONS)return invalidDraft();
      removeOverlayIds=value.removeOverlayIds.map(draftId).sort();
      if(new Set(removeOverlayIds).size!==removeOverlayIds.length)return invalidDraft();
    }
    return JSON.stringify({ contentId, generation: value.generation, action: value.action, screenId, expectedScreenDigest: value.expectedScreenDigest,
      crop, ...(removeOverlayIds?{removeOverlayIds}:{}), expectedRevision: value.expectedRevision, sourceOperationId: null, expectedOperationId: null });
  }
  if (!removing && (value.action === 'undo' || value.action === 'redo') && value.crop === null && value.expectedRevision === null) {
    return JSON.stringify({ contentId, generation: value.generation, action: value.action, screenId, expectedScreenDigest: value.expectedScreenDigest,
      crop: null, expectedRevision: null, sourceOperationId: uuid(value.sourceOperationId), expectedOperationId: uuid(value.expectedOperationId) });
  }
  return invalidDraft();
}

function equal(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object' || Array.isArray(left) !== Array.isArray(right)) return false;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every(key => Object.hasOwn(right, key)
    && equal((left as Record<string, unknown>)[key], (right as Record<string, unknown>)[key]));
}
/** Reject non-JSON data without reading accessors; bound work before native allocation. */
function snapshotPreflight(value: unknown) {
  const ancestors = new Set<object>(); let nodes = 0, bytes = 0;
  const charge = (size: number) => { bytes += size; if (bytes > DRAFT_MAX_CANONICAL_BYTES) invalidDraft(); };
  function visit(value: unknown, depth: number): void {
    if (depth > 64 || ++nodes > DRAFT_MAX_CANONICAL_BYTES) return invalidDraft();
    if (value === null || typeof value === 'boolean' || typeof value === 'number' && Number.isFinite(value)) { charge(JSON.stringify(value).length); return; }
    if (typeof value === 'string') {
      if (value.length > DRAFT_MAX_CANONICAL_BYTES) return invalidDraft();
      charge(new TextEncoder().encode(JSON.stringify(value)).byteLength); return;
    }
    if (!value || typeof value !== 'object' || ancestors.has(value)) return invalidDraft();
    const array = Array.isArray(value), prototype = Object.getPrototypeOf(value);
    if (prototype !== (array ? Array.prototype : Object.prototype) && (array || prototype !== null)) return invalidDraft();
    const descriptors = Object.getOwnPropertyDescriptors(value), keys = Reflect.ownKeys(value);
    if (keys.some(key => typeof key !== 'string' || !('value' in descriptors[key]!))) return invalidDraft();
    if (array && (value.length > 2000 || keys.length !== value.length + 1
      || keys.some(key => key !== 'length' && !/^(0|[1-9][0-9]*)$/.test(key as string)))) return invalidDraft();
    ancestors.add(value); charge(2);
    try {
      let first = true;
      for (const key of keys as string[]) {
        if (array && key === 'length') continue;
        if (!descriptors[key]!.enumerable) return invalidDraft();
        if (!first) charge(1); first = false;
        if (!array) charge(new TextEncoder().encode(JSON.stringify(key)).byteLength + 1);
        visit(descriptors[key]!.value, depth + 1);
      }
    } finally { ancestors.delete(value); }
  }
  visit(value, 0);
}
/** Reuse retained native schema validation rather than label/input normalization.
 * Return the literal clone so JSON field order and optional absence stay intact. */
function screenshot(value: unknown): DemoScreenshotScreen {
  snapshotPreflight(value);
  if (!value || typeof value !== 'object' || Array.isArray(value) || 'cardKind' in value) return invalidDraft();
  const screen = value as DemoScreenshotScreen;
  if (!Array.isArray(screen.overlays) || screen.overlays.length > DRAFT_MAX_ACTIONS) return invalidDraft();
  const text = (value: unknown) => { if (typeof value !== 'string') return invalidDraft(); return new Y.Text(value); };
  const doc = new Y.Doc();
  try {
    const screens = doc.getMap<Y.Map<unknown>>('screens'), overlays = doc.getMap<unknown>('overlays');
    const order = new Y.Array<string>(), record = new Y.Map<unknown>([
      ['id', screen.id], ['title', text(screen.title)], ['assetId', screen.assetId], ['altText', text(screen.altText)],
      ['width', screen.width], ['height', screen.height], ['fit', screen.fit], ['overlayOrder', order],
    ]);
    if (Object.hasOwn(screen, 'crop')) record.set('crop', structuredClone(screen.crop));
    screens.set(draftId(screen.id), record);
    for (const overlay of screen.overlays) {
      if (!overlay || typeof overlay !== 'object' || Array.isArray(overlay)) return invalidDraft();
      const fields = new Y.Map<unknown>();
      for (const [key, value] of Object.entries(overlay)) {
        if (key === 'appearance') continue;
        fields.set(key, key === 'body' && overlay.type === 'text' ? draftBodyToNative(overlay.body)
          : ['title', 'accessibleText', 'tooltip'].includes(key) || key === 'body' ? text(value)
          : ['point', 'rect', 'destination'].includes(key) ? new Y.Map(Object.entries(value)) : value);
      }
      if (overlay.type !== 'guide') { fields.set('screenId', screen.id); fields.set('deleted', false); }
      if (overlay.type === 'guide' && Object.hasOwn(overlay, 'appearance')) {
        exact(overlay.appearance, ['placement', 'pointerVisible']);
        if (overlay.appearance!.placement !== 'auto') fields.set('bubblePlacement', overlay.appearance!.placement);
        if (overlay.appearance!.pointerVisible === false) fields.set('pointerVisible', false);
      }
      overlays.set(draftId(overlay.id), fields); order.push([overlay.id]);
    }
    const canonical = materializeDemoScreen(screen.id, record, overlays);
    if (!equal(canonical, value)) return invalidDraft();
    return structuredClone(screen);
  } catch { return invalidDraft(); } finally { doc.destroy(); }
}
/** Validate a retained Crop receipt before recovery or actor history consumes it. */
export function validateDemoScreenCropOperation(value: unknown): DemoScreenCropOperation {
  exact(value, ['operationId', 'action', 'screenId', 'beforeDigest', 'afterDigest', 'sourceOperationId', 'generation', 'revision', 'history']);
  if (!Number.isSafeInteger(value.generation) || (value.generation as number) < 1 || (value.generation as number) > 1e9
    || !Number.isSafeInteger(value.revision) || (value.revision as number) < 1
    || typeof value.beforeDigest !== 'string' || !/^[0-9a-f]{64}$/.test(value.beforeDigest)
    || typeof value.afterDigest !== 'string' || !/^[0-9a-f]{64}$/.test(value.afterDigest)
    || value.beforeDigest === value.afterDigest) return invalidDraft();
  const operationId = uuid(value.operationId), screenId = draftId(value.screenId);
  let history: DemoScreenCropOperation['history'] = null, sourceOperationId: string | null = null;
  if (value.action === 'save' && value.sourceOperationId === null) {
    exact(value.history, ['before', 'after']);
    const before = screenshot(value.history.before), after = screenshot(value.history.after);
    if (before.id !== screenId || after.id !== screenId || !demoCropTransitionValid(before,after)) return invalidDraft();
    history = { before, after };
  } else if ((value.action === 'undo' || value.action === 'redo') && value.history === null) sourceOperationId = uuid(value.sourceOperationId);
  else return invalidDraft();
  return { operationId, action: value.action as DemoScreenCropOperation['action'], screenId,
    beforeDigest: value.beforeDigest, afterDigest: value.afterDigest, sourceOperationId,
    generation: value.generation as number, revision: value.revision as number, history };
}
