import type { DraftKind } from './draft-types';
import { validateDocumentBlockPlacement, type DocumentBlockPlacement } from './document-ordering';
import { validateDemoScreenPlacement, type DemoScreenPlacement } from './demo-screen-operations';
import { draftId, invalidDraft } from './draft-validation';
export type CaptureDestination = { type: 'new'; kind: DraftKind } |
  { type: 'existing'; kind: 'document'; contentId: string; expectedGeneration: number; expectedRevision: number; placement: DocumentBlockPlacement } |
  { type: 'existing'; kind: 'demo'; contentId: string; expectedGeneration: number; expectedRevision: number; placement: DemoScreenPlacement };
function revision(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > 1000000000) return invalidDraft();
  return value;
}
/** Wire grammar only: the server must freshly authorize the target against the frozen capture scope. */
export function validateCaptureDestination(value: unknown): CaptureDestination {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return invalidDraft();
  const input = value as Record<string, unknown>;
  const keys = input.type === 'new' ? ['type', 'kind'] : input.type === 'existing'
    ? ['type', 'kind', 'contentId', 'expectedGeneration', 'expectedRevision', 'placement'] : null;
  if (!keys || Object.keys(input).length !== keys.length || Object.keys(input).some(key => !keys.includes(key))
    || (input.kind !== 'document' && input.kind !== 'demo')) return invalidDraft();
  if (input.type === 'new') return { type: 'new', kind: input.kind };
  const common = { type: 'existing' as const, contentId: draftId(input.contentId),
    expectedGeneration: revision(input.expectedGeneration), expectedRevision: revision(input.expectedRevision) };
  if (input.kind === 'document') {
    const placement = validateDocumentBlockPlacement(input.placement as DocumentBlockPlacement);
    if (placement.previousBlockId !== null && placement.previousBlockId === placement.nextBlockId) return invalidDraft();
    return { ...common, kind: 'document', placement };
  }
  return { ...common, kind: 'demo', placement: validateDemoScreenPlacement(input.placement) };
}
