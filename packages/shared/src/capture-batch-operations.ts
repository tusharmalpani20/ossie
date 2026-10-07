import { draftId, invalidDraft } from './draft-validation';

export type CaptureBatchProposal = { generation: number; action: 'remove' | 'restore';
  sourceOperationId: string; expectedOperationId: string };
export type CaptureBatchOperation = CaptureBatchProposal & { operationId: string; revision: number };
function operation(value: unknown): string {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) return invalidDraft();
  // Finish receipts use text IDs and preserve accepted UUID spelling.
  return value;
}
export function canonicalCaptureBatchProposal(value: unknown): string {
  const keys = ['contentId', 'generation', 'action', 'sourceOperationId', 'expectedOperationId'];
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== keys.length
    || Object.keys(value).some(key => !keys.includes(key))) return invalidDraft();
  const input = value as Record<string, unknown>;
  if (typeof input.generation !== 'number' || !Number.isSafeInteger(input.generation) || input.generation < 1 || input.generation > 1e9
    || input.action !== 'remove' && input.action !== 'restore') return invalidDraft();
  return JSON.stringify({ contentId: draftId(input.contentId), generation: input.generation, action: input.action,
    sourceOperationId: operation(input.sourceOperationId), expectedOperationId: operation(input.expectedOperationId) });
}
