import { validateAppearanceChoice, type AppearanceChoice } from './organization-appearance';

/** Current presentation is read separately from immutable Publication content. */
export type PublicationAppearance = {
  content: { id: string; projectId: string; kind: 'document' | 'demo' };
  appearance: AppearanceChoice;
};

function exact(value: unknown, keys: string[]): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || Object.getPrototypeOf(value) !== Object.prototype) return null;
  const ownKeys = Reflect.ownKeys(value);
  return ownKeys.length === keys.length && ownKeys.every(key => typeof key === 'string' && keys.includes(key))
    ? value as Record<string, unknown> : null;
}
const id = (value: unknown): value is string => typeof value === 'string' && /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(value);

export function validatePublicationAppearance(value: unknown): PublicationAppearance | null {
  const receipt = exact(value, ['content', 'appearance']);
  if (!receipt) return null;
  const content = exact(receipt.content, ['id', 'projectId', 'kind']);
  const appearance = validateAppearanceChoice(receipt.appearance);
  if (!content || !id(content.id) || !id(content.projectId)
    || content.kind !== 'document' && content.kind !== 'demo' || !appearance) return null;
  return { content: { id: content.id, projectId: content.projectId, kind: content.kind }, appearance };
}
