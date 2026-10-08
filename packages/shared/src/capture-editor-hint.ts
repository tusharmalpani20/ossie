import { validateCaptureDestination, type CaptureDestination } from './capture-destination';
import { draftId } from './draft-validation';
export type CaptureEditorHint = { version: 1; origin: string; projectId: string; destination: Extract<CaptureDestination, { type: 'existing'; kind: 'document' }> };
export type CaptureEditorHintScope = { origin: string; projectId: string; contentId?: string };

/** Page data is an untrusted hint, never capture or Project authority. */
function plainData(value: unknown, keys: string[]): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) return false;
  const own = Reflect.ownKeys(value);
  return own.length === keys.length && own.every(key => typeof key === 'string' && keys.includes(key)
    && Object.getOwnPropertyDescriptor(value, key)?.enumerable === true
    && Object.hasOwn(Object.getOwnPropertyDescriptor(value, key)!, 'value'));
}
function canonicalOrigin(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 2048) return false;
  const url = new URL(value);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.origin !== value || url.username || url.password || url.pathname !== '/' || url.search || url.hash
    || !(url.protocol === 'https:' || url.protocol === 'http:' && loopback)) return false;
  // Keep the existing extension instance hostname policy, while accepting no normalization.
  return !!url.hostname && (loopback || url.hostname.includes('.') || url.hostname.startsWith('['))
    && (url.hostname.startsWith('[') || url.hostname.split('.').every(part => /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(part)));
}
export function validateCaptureEditorHint(value: unknown, expected: CaptureEditorHintScope): CaptureEditorHint | null {
  try {
    if (!plainData(value, ['version', 'origin', 'projectId', 'destination']) || value.version !== 1
      || !canonicalOrigin(value.origin) || value.origin !== expected.origin || draftId(value.projectId) !== expected.projectId) return null;
    const destination = value.destination;
    if (!plainData(destination, ['type', 'kind', 'contentId', 'expectedGeneration', 'expectedRevision', 'placement'])
      || destination.type !== 'existing' || destination.kind !== 'document'
      || !plainData(destination.placement, ['sectionId', 'previousBlockId', 'nextBlockId'])) return null;
    const checked = validateCaptureDestination(destination);
    if (checked.type !== 'existing' || checked.kind !== 'document'
      || expected.contentId !== undefined && checked.contentId !== expected.contentId) return null;
    return { version: 1, origin: value.origin, projectId: value.projectId as string, destination: checked };
  } catch { return null; }
}
/** A bounded inert page string contains only the destination descriptor, never source prose. */
export function parseCaptureEditorHint(value: unknown, expected: CaptureEditorHintScope): CaptureEditorHint | null {
  if (typeof value !== 'string' || value.length > 4096) return null;
  try { return validateCaptureEditorHint(JSON.parse(value), expected); }
  catch { return null; }
}
