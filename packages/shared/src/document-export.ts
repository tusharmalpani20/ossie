import { appearancePresetIds, appearanceFontPairIds, type AppearanceFontPairId } from './organization-appearance';
export const documentExportThemes = appearancePresetIds;
export type DocumentExportTheme = typeof documentExportThemes[number];
export const documentExportFormats = ['html', 'markdown', 'pdf'] as const;
export type DocumentExportFormat = typeof documentExportFormats[number];
export type DocumentExportSource = { kind: 'publication'; publicationId: string } | { kind: 'draft'; generation: number; revision: number; draftDigest: string };
export type DocumentExportOptions = { includeContents: boolean; includeSourceLinks: boolean; includeCaptions: boolean; themeColors: boolean };
export type DocumentExportPdfOptions = { pageSize: 'a4' | 'letter'; orientation: 'portrait' | 'landscape'; includeCover: boolean; printBackground: boolean; imageQuality: 'original' | 'compact' };
type DocumentExportCommon = { source: DocumentExportSource; publicationTheme: DocumentExportTheme; publicationFontPair: AppearanceFontPairId; options: DocumentExportOptions };
export type DocumentExportProposal = DocumentExportCommon & ({ format: 'html' | 'markdown' } | { format: 'pdf'; pdf: DocumentExportPdfOptions });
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
  const isPdf = !!value && typeof value === 'object' && (value as { format?: unknown }).format === 'pdf';
  const v = exactObject(value, isPdf ? ['source', 'format', 'publicationTheme', 'publicationFontPair', 'options', 'pdf'] : ['source', 'format', 'publicationTheme', 'publicationFontPair', 'options']);
  if (!v || !documentExportFormats.includes(v.format as DocumentExportFormat) || !documentExportThemes.includes(v.publicationTheme as DocumentExportTheme)
    || !appearanceFontPairIds.includes(v.publicationFontPair as AppearanceFontPairId)) return null;
  const selected = source(v.source);
  const options = exactObject(v.options, ['includeContents', 'includeSourceLinks', 'includeCaptions', 'themeColors']);
  if (!selected || !options || Object.values(options).some(option => typeof option !== 'boolean')) return null;
  const common = { source: selected, publicationTheme: v.publicationTheme as DocumentExportTheme, publicationFontPair: v.publicationFontPair as AppearanceFontPairId,
    options: { includeContents: options.includeContents as boolean, includeSourceLinks: options.includeSourceLinks as boolean,
      includeCaptions: options.includeCaptions as boolean, themeColors: options.themeColors as boolean } };
  if (v.format === 'pdf') {
    const pdf = exactObject(v.pdf, ['pageSize', 'orientation', 'includeCover', 'printBackground', 'imageQuality']);
    if (!pdf || (pdf.pageSize !== 'a4' && pdf.pageSize !== 'letter') || (pdf.orientation !== 'portrait' && pdf.orientation !== 'landscape') ||
      typeof pdf.includeCover !== 'boolean' || typeof pdf.printBackground !== 'boolean' || (pdf.imageQuality !== 'original' && pdf.imageQuality !== 'compact')) return null;
    return { source: common.source, format: 'pdf', publicationTheme: common.publicationTheme, publicationFontPair: common.publicationFontPair, options: common.options,
      pdf: { pageSize: pdf.pageSize, orientation: pdf.orientation, includeCover: pdf.includeCover, printBackground: pdf.printBackground, imageQuality: pdf.imageQuality } };
  }
  return { source: common.source, format: v.format as 'html' | 'markdown', publicationTheme: common.publicationTheme, publicationFontPair: common.publicationFontPair, options: common.options };
}

/** Stable validated ordering binds retries to the reviewed source, preset, whole font pair and options. */
export function canonicalDocumentExportProposal(proposal: DocumentExportProposal): string {
  const config = validateDocumentExportProposal(proposal);
  if (!config) throw new Error('This Document export proposal is invalid.');
  return JSON.stringify(config);
}

/** Download labels are presentation only; they are never archive paths or source authority. */
export function documentExportFilename(title: string, selected: DocumentExportSource, format: DocumentExportFormat = 'html'): string {
  const config = source(selected);
  if (!config || !documentExportFormats.includes(format)) throw new Error('This Document export source or format is invalid.');
  const extension = format === 'pdf' ? 'pdf' : 'zip';
  const suffix = config.kind === 'draft' ? `-unpublished-draft-${format}.${extension}` : `-${format}.${extension}`;
  const stem = title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 99 - suffix.length).replace(/-+$/g, '') || 'document';
  return stem + suffix;
}
/** Absolute transport ceiling; operator limits may be lower. */
export const DOCUMENT_EXPORT_MAX_RESPONSE_BYTES = 256 * 1024 * 1024;
