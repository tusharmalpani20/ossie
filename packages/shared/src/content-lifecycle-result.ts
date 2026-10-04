import { validateContentLifecycleReview, type ContentLifecycleReview } from './content-lifecycle';
import { validateContentLifecycleReceipt, type ContentLifecycleReceipt } from './content-lifecycle-receipt';

export type ContentLifecycleResult = { operation: ContentLifecycleReceipt | null; review: ContentLifecycleReview };

/** Historical outcome and current review are separate facts; neither substitutes for current authority. */
export function validateContentLifecycleResult(value: unknown): ContentLifecycleResult | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || Object.getPrototypeOf(value) !== Object.prototype) return null;
  const keys = Reflect.ownKeys(value);
  if (keys.length !== 2 || keys.some(key => key !== 'operation' && key !== 'review')) return null;
  const input = value as Record<string, unknown>;
  const review = validateContentLifecycleReview(input.review);
  const operation = input.operation === null ? null : validateContentLifecycleReceipt(input.operation);
  if (!review || (input.operation !== null && !operation)) return null;
  if (operation) {
    const saved = operation.review.content, current = review.content;
    if (saved.id !== current.id || saved.organizationId !== current.organizationId
      || saved.projectId !== current.projectId || saved.kind !== current.kind
      || saved.lifecycleRevision > current.lifecycleRevision
      || Date.parse(operation.review.asOf) > Date.parse(review.asOf)) return null;
    if (saved.lifecycleRevision === current.lifecycleRevision) {
      if (saved.deletedAt !== current.deletedAt || saved.recoveryDeadline !== current.recoveryDeadline) return null;
      if (current.deletedAt !== null) {
        if (saved.generation !== current.generation || saved.revision !== current.revision || saved.title !== current.title) return null;
      } else if (current.generation < saved.generation || current.revision < saved.revision
        || (current.generation === saved.generation && current.revision === saved.revision && current.title !== saved.title)) return null;
    }
  }
  return { operation, review };
}
