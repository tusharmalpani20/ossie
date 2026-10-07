import type { DocumentCrop } from './draft-types';
import { validateDocumentCrop } from './document-annotations';
import { draftId, invalidDraft } from './draft-validation';

export type DemoScreenCropProposal = {
  generation: number;
  action: 'save' | 'undo' | 'redo';
  screenId: string;
  expectedScreenDigest: string;
  crop: DocumentCrop | null;
  expectedRevision: number | null;
  sourceOperationId: string | null;
  expectedOperationId: string | null;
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
/** Full-source review owns only optional crop. Null is explicit Clear on Save;
 * inverses resolve the original geometry from their retained server receipt. */
export function canonicalDemoScreenCropProposal(value: DemoScreenCropProposal & { contentId: string }): string {
  exact(value, ['contentId', 'generation', 'action', 'screenId', 'expectedScreenDigest', 'crop', 'expectedRevision', 'sourceOperationId', 'expectedOperationId']);
  if (!Number.isSafeInteger(value.generation) || value.generation < 1 || value.generation > 1e9
    || typeof value.expectedScreenDigest !== 'string' || !/^[0-9a-f]{64}$/.test(value.expectedScreenDigest)) return invalidDraft();
  const contentId = draftId(value.contentId), screenId = draftId(value.screenId);
  if (value.action === 'save' && Number.isSafeInteger(value.expectedRevision) && value.expectedRevision! >= 1
    && value.sourceOperationId === null && value.expectedOperationId === null) {
    let crop: DocumentCrop | null = null;
    if (value.crop !== null) { exact(value.crop, ['x', 'y', 'width', 'height']); crop = validateDocumentCrop(value.crop); }
    return JSON.stringify({ contentId, generation: value.generation, action: value.action, screenId, expectedScreenDigest: value.expectedScreenDigest,
      crop, expectedRevision: value.expectedRevision, sourceOperationId: null, expectedOperationId: null });
  }
  if ((value.action === 'undo' || value.action === 'redo') && value.crop === null && value.expectedRevision === null) {
    return JSON.stringify({ contentId, generation: value.generation, action: value.action, screenId, expectedScreenDigest: value.expectedScreenDigest,
      crop: null, expectedRevision: null, sourceOperationId: uuid(value.sourceOperationId), expectedOperationId: uuid(value.expectedOperationId) });
  }
  return invalidDraft();
}
