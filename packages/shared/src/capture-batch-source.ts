import { buildCaptureDraft } from './draft';
import type { CaptureDraftInput, DocumentStep, DemoScreenshotScreen } from './draft-types';
import { draftId, invalidDraft } from './draft-validation';
import { validateCaptureDestination } from './capture-destination';
import type { DocumentBlockPlacement } from './document-ordering';
import type { DemoScreenPlacement } from './demo-screen-operations';

type Common = { actorId: string; contentId: string; captureSessionId: string; operationId: string;
  generation: number; revision: number; insertedIds: string[]; insertedGuideIds: string[] };
export type CaptureBatchSource = Common & (
  { kind: 'document'; placement: DocumentBlockPlacement; units: DocumentStep[];
    anchors: { id: string; sequence: string; screenshotSequence: string }[] } |
  { kind: 'demo'; placement: DemoScreenPlacement; units: DemoScreenshotScreen[];
    anchors: { id: string; sequence: string }[] });

function fields(value: unknown, keys: string[]): Record<string, any> {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || Object.keys(value).length !== keys.length || Object.keys(value).some(key => !keys.includes(key))) return invalidDraft();
  return value as Record<string, any>;
}
function version(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > 1e9) return invalidDraft();
  return value;
}
function sequence(value: unknown): string {
  if (typeof value !== 'string' || !/^[1-9][0-9]{0,18}$/.test(value) || BigInt(value) > 9223372036854775807n) return invalidDraft();
  return value;
}
function ids(value: unknown, count: number): string[] {
  if (!Array.isArray(value) || value.length !== count) return invalidDraft();
  const result = value.map(draftId);
  if (new Set(result).size !== result.length) return invalidDraft();
  return result;
}
/** Retained/wire JSON is data, never an accessor, native object or cyclic graph. */
function copyJson(value: unknown): any {
  let nodes = 0;
  function copy(input: unknown, depth: number): any {
    // A valid annotation-heavy batch can exceed 30,000 nodes while remaining
    // well below the retained byte budget. Keep this bound consistent with JSON.
    if (++nodes > 2 * 1024 * 1024 || depth > 32) return invalidDraft();
    if (input === null || typeof input === 'string' || typeof input === 'boolean') return input;
    if (typeof input === 'number' && Number.isFinite(input)) return input;
    if (!input || typeof input !== 'object') return invalidDraft();
    const array = Array.isArray(input);
    if (Object.getPrototypeOf(input) !== (array ? Array.prototype : Object.prototype)) return invalidDraft();
    const keys = Reflect.ownKeys(input);
    if (array && (keys.length !== input.length + 1 || input.length > 1000)) return invalidDraft();
    const result: any = array ? [] : {};
    for (const key of keys) {
      if (array && key === 'length') continue;
      if (typeof key !== 'string' || array && !/^(0|[1-9][0-9]*)$/.test(key)) return invalidDraft();
      const descriptor = Object.getOwnPropertyDescriptor(input, key)!;
      if (!descriptor.enumerable || !Object.hasOwn(descriptor, 'value')) return invalidDraft();
      Object.defineProperty(result, key, { value: copy(descriptor.value, depth + 1), enumerable: true, writable: true, configurable: true });
    }
    return result;
  }
  const result = copy(value, 0);
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > 2 * 1024 * 1024) return invalidDraft();
  return result;
}
function same(left: any, right: any): boolean {
  if (left === right) return true;
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object' || Array.isArray(left) !== Array.isArray(right)) return false;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every(key => Object.hasOwn(right, key) && same(left[key], right[key]));
}

/** Validated original batch only; current Draft/actor authority is checked separately. */
export function validateCaptureBatchSource(value: unknown): CaptureBatchSource {
  const raw = fields(copyJson(value), ['actorId', 'contentId', 'captureSessionId', 'operationId', 'kind',
    'generation', 'revision', 'placement', 'insertedIds', 'insertedGuideIds', 'units', 'anchors']);
  const actorId = draftId(raw.actorId), contentId = draftId(raw.contentId), captureSessionId = draftId(raw.captureSessionId);
  if (typeof raw.operationId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw.operationId)) return invalidDraft();
  const generation = version(raw.generation), revision = version(raw.revision);
  const destination = validateCaptureDestination({ type: 'existing', kind: raw.kind, contentId,
    expectedGeneration: generation, expectedRevision: revision, placement: raw.placement });
  if (destination.type !== 'existing' || !Array.isArray(raw.units) || raw.units.length < 1 || raw.units.length > 200) return invalidDraft();
  const insertedIds = ids(raw.insertedIds, raw.units.length), insertedGuideIds = ids(raw.insertedGuideIds, raw.kind === 'demo' ? raw.units.length : 0);
  const occupied = Object.values(destination.placement).filter(id => id !== null);
  const allocated = [...insertedIds, ...insertedGuideIds];
  if (new Set(occupied).size !== occupied.length || new Set(allocated).size !== allocated.length
    || allocated.some(id => occupied.includes(id) || [actorId, contentId, captureSessionId].includes(id))) return invalidDraft();
  const inputs: CaptureDraftInput[] = raw.units.map((unit: any, index: number) => {
    if (!unit || typeof unit !== 'object' || Array.isArray(unit)) return invalidDraft();
    if (unit.id !== insertedIds[index]) return invalidDraft();
    if (raw.kind === 'document') {
      fields(unit, ['id', 'type', 'title', 'body', 'sourceUrl', 'assetId', 'altText', 'annotations']);
      return { assetId: unit.assetId, width: 1, height: 1, instruction: unit.title,
        altText: unit.altText, sourceUrl: unit.sourceUrl, click: { x: 0, y: 0 }, annotations: unit.annotations };
    }
    fields(unit, ['id', 'title', 'assetId', 'altText', 'width', 'height', 'fit', 'overlays']);
    if (!Array.isArray(unit.overlays) || unit.overlays.length !== 1) return invalidDraft();
    const guide = fields(unit.overlays[0], ['id', 'type', 'title', 'body', 'accessibleText', 'point', 'trigger', 'enabled', 'destination']);
    if (guide.id !== insertedGuideIds[index]) return invalidDraft();
    return { assetId: unit.assetId, width: unit.width, height: unit.height, instruction: unit.title,
      altText: unit.altText, sourceUrl: null, click: guide.point };
  });
  // A named following Screen proves this is not the Demo end. A null neighbor
  // can still continue across Chapters, so both endings remain valid there.
  if (destination.kind === 'demo' && destination.placement.nextScreenId !== null
    && !same(raw.units.at(-1).overlays[0].destination, { type: 'next' })) return invalidDraft();
  // Bootstrap supplies the complete initial capture grammar, including empty bodies,
  // annotation bounds and original screenshot/Guide geometry, without another parser.
  const draft = buildCaptureDraft(raw.kind, 'Capture batch', '', inputs).canonical;
  const expected = draft.kind === 'document' ? draft.sections[0]!.blocks : draft.chapters[0]!.screens;
  expected.forEach((unit, index) => {
    unit.id = insertedIds[index]!;
    if (draft.kind === 'demo' && 'overlays' in unit) {
      unit.overlays[0]!.id = insertedGuideIds[index]!;
      const destination = raw.units[index].overlays[0].destination;
      if (index === expected.length - 1 && same(destination, { type: 'next' }))
        (unit.overlays[0] as any).destination = { type: 'next' };
    }
    if (!same(unit, raw.units[index])) return invalidDraft();
  });
  if (!Array.isArray(raw.anchors) || raw.anchors.length !== insertedIds.length) return invalidDraft();
  raw.anchors.forEach((anchor: any, index: number) => {
    fields(anchor, raw.kind === 'document' ? ['id', 'sequence', 'screenshotSequence'] : ['id', 'sequence']);
    if (anchor.id !== insertedIds[index]) return invalidDraft();
    sequence(anchor.sequence);
    if (raw.kind === 'document') sequence(anchor.screenshotSequence);
  });
  return { ...raw, actorId, contentId, captureSessionId, generation, revision,
    placement: destination.placement, insertedIds, insertedGuideIds } as CaptureBatchSource;
}
