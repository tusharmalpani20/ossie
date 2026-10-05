import { DraftValidationError, validateCaptureDestination, type CaptureDestination } from '@ossie/shared';
import { ApiError } from './core';
import { captureOperationPattern, exactFields } from './capture-validation';
import { extensionDigest } from './extension-protocol';
export type CaptureStartProposal = { operationId: string; destination: CaptureDestination };
export type CaptureStartScope = { projectId: string; instanceId: string; origin: string };

/** Grammar and operation binding only; current authority and durable freezing remain the caller's job. */
export function captureStartProposal(body: unknown): CaptureStartProposal {
  exactFields(body, ['operationId', 'kind', 'destination']);
  const explicit = Object.hasOwn(body, 'destination'), fields = explicit ? ['operationId', 'destination'] : ['operationId', 'kind'];
  if (Object.keys(body).length !== 2 || Object.keys(body).some(key => !fields.includes(key))
    || typeof body.operationId !== 'string' || !captureOperationPattern.test(body.operationId))
    throw new ApiError(422, 'Choose a valid capture kind, destination and operation.');
  try {
    const destination = validateCaptureDestination(explicit ? body.destination : { type: 'new', kind: body.kind });
    // Preserve UUID spelling: existing capture operation keys are stored case-sensitively.
    return { operationId: body.operationId, destination };
  } catch (error) {
    if (error instanceof DraftValidationError) throw new ApiError(422, 'Choose a valid capture kind, destination and operation.');
    throw error;
  }
}
/** The mounted Start contract stays legacy new-only until server freeze and existing Finish are integrated. */
export function newCaptureStartProposal(body: unknown): CaptureStartProposal & { destination: Extract<CaptureDestination,{type:'new'}> } {
  exactFields(body, ['operationId', 'kind']);
  const parsed = captureStartProposal(body);
  if (parsed.destination.type !== 'new') throw new ApiError(422, 'Choose a valid capture kind and operation.');
  return { operationId: parsed.operationId, destination: parsed.destination };
}
export function captureStartDigest(scope: CaptureStartScope, proposal: CaptureStartProposal): string {
  const { destination } = captureStartProposal({ operationId: proposal.operationId, destination: proposal.destination });
  const bound = { projectId: scope.projectId, instanceId: scope.instanceId, origin: scope.origin };
  // Keep the exact legacy hash bytes for previously saved new-capture operations.
  return extensionDigest(JSON.stringify(destination.type === 'new' ? { ...bound, kind: destination.kind } : { ...bound, destination }));
}
