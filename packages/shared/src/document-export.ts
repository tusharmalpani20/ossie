export const documentExportThemes = ['ossie-pop', 'confetti', 'midnight-signal', 'citrus-field', 'atelier', 'quiet-current'] as const;
export type DocumentExportTheme = typeof documentExportThemes[number];
export const documentExportFormats = ['html', 'markdown'] as const;
export type DocumentExportFormat = typeof documentExportFormats[number];
export type DocumentExportSource = { kind: 'publication'; publicationId: string } | { kind: 'draft'; generation: number; revision: number; draftDigest: string };
export type DocumentExportOptions = { includeContents: boolean; includeSourceLinks: boolean; includeCaptions: boolean; themeColors: boolean };
export type DocumentExportProposal = { source: DocumentExportSource; format: DocumentExportFormat; publicationTheme: DocumentExportTheme; options: DocumentExportOptions };
function exactObject(value: unknown, keys: readonly string[]): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) return null;
  const v = value as Record<string, unknown>;
  return Object.keys(v).length === keys.length && Object.keys(v).every(key => keys.includes(key)) ? v : null;
}
function positiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1;
}
function source(value: unknown): DocumentExportSource | null {
  const kind = value && typeof value === 'object' ? (value as { kind?: unknown }).kind : undefined;
  if (kind === 'publication') {
    const v = exactObject(value, ['kind', 'publicationId']);
    return v && typeof v.publicationId === 'string' && /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(v.publicationId)
      ? { kind: 'publication', publicationId: v.publicationId } : null;
  }
  if (kind === 'draft') {
    const v = exactObject(value, ['kind', 'generation', 'revision', 'draftDigest']);
    return v && positiveInteger(v.generation) && positiveInteger(v.revision) && typeof v.draftDigest === 'string' && /^[0-9a-f]{64}$/.test(v.draftDigest)
      ? { kind: 'draft', generation: v.generation, revision: v.revision, draftDigest: v.draftDigest } : null;
  }
  return null;
}

/** A source is a retained immutable copy or an exact saved fence, never a mutable client snapshot. */
export function validateDocumentExportProposal(value: unknown): DocumentExportProposal | null {
  const v = exactObject(value, ['source', 'format', 'publicationTheme', 'options']);
  if (!v || !documentExportFormats.includes(v.format as DocumentExportFormat) || !documentExportThemes.includes(v.publicationTheme as DocumentExportTheme)) return null;
  const selected = source(v.source);
  const options = exactObject(v.options, ['includeContents', 'includeSourceLinks', 'includeCaptions', 'themeColors']);
  if (!selected || !options || Object.values(options).some(option => typeof option !== 'boolean')) return null;
  return { source: selected, format: v.format as DocumentExportFormat, publicationTheme: v.publicationTheme as DocumentExportTheme,
    options: { includeContents: options.includeContents as boolean, includeSourceLinks: options.includeSourceLinks as boolean,
      includeCaptions: options.includeCaptions as boolean, themeColors: options.themeColors as boolean } };
}

/** Stable validated ordering binds retries to the same reviewed source, theme and options. */
export function canonicalDocumentExportProposal(proposal: DocumentExportProposal): string {
  const config = validateDocumentExportProposal(proposal);
  if (!config) throw new Error('This Document export proposal is invalid.');
  return JSON.stringify(config);
}

/** Download labels are presentation only; they are never archive paths or source authority. */
export function documentExportFilename(title: string, selected: DocumentExportSource, format: DocumentExportFormat = 'html'): string {
  const config = source(selected);
  if (!config || !documentExportFormats.includes(format)) throw new Error('This Document export source or format is invalid.');
  const suffix = config.kind === 'draft' ? `-unpublished-draft-${format}.zip` : `-${format}.zip`;
  const stem = title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 99 - suffix.length).replace(/-+$/g, '') || 'document';
  return stem + suffix;
}
/** Absolute transport ceiling; operator limits may be lower. */
export const DOCUMENT_EXPORT_MAX_RESPONSE_BYTES = 256 * 1024 * 1024;
