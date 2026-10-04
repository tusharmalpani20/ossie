import { validateContentLifecycleReview, type ContentLifecycleReview } from './content-lifecycle';

export type ContentLifecycleReceipt = {
  operationId: string;
  actorId: string;
  action: 'delete' | 'restore';
  review: ContentLifecycleReview;
};

/** An immutable historical outcome; its review never grants current authority. */
export function validateContentLifecycleReceipt(value: unknown): ContentLifecycleReceipt | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || Object.getPrototypeOf(value) !== Object.prototype) return null;
  const keys = Reflect.ownKeys(value);
  const expected = ['operationId', 'actorId', 'action', 'review'];
  if (keys.length !== expected.length || keys.some(key => typeof key !== 'string' || !expected.includes(key))) return null;
  const row = value as Record<string, unknown>;
  if (typeof row.operationId !== 'string'
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(row.operationId)
    || typeof row.actorId !== 'string' || !/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(row.actorId)
    || (row.action !== 'delete' && row.action !== 'restore')) return null;
  const review = validateContentLifecycleReview(row.review);
  if (!review) return null;
  if (row.action === 'delete') {
    if (review.content.deletedAt === null || review.content.recoveryDeadline === null
      || review.content.lifecycleRevision < 2 || !review.canRestore) return null;
  } else if (review.content.deletedAt !== null || review.content.recoveryDeadline !== null
    || review.content.lifecycleRevision < 3 || review.canRestore) return null;
  return { operationId: row.operationId, actorId: row.actorId, action: row.action, review };
}
