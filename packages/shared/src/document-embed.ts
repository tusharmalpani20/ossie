import type { DocumentLinkPath } from './document-link-operations';
import { publicLinkPath } from './public-link-path';

export type DocumentEmbedChrome = 'current' | 'light' | 'dark';
export type DocumentEmbedConfig = { sizing: 'responsive' | 'fixed'; width: number; height: number; title: string; chrome: DocumentEmbedChrome };
export type DocumentPreviewScope = { contentId: string; linkId: string };
export function defaultDocumentEmbedConfig(title: string): DocumentEmbedConfig { return { sizing: 'responsive', width: 960, height: 540, title, chrome: 'current' }; }
const keys = ['sizing', 'width', 'height', 'title', 'chrome'];
function chrome(value: unknown): value is DocumentEmbedChrome { return value === 'current' || value === 'light' || value === 'dark'; }
function dimension(value: unknown, minimum: number): value is number { return typeof value === 'number' && Number.isSafeInteger(value) && value >= minimum && value <= 4096; }

/** Validate cached fixed dimensions even in responsive mode, preserving the complete local proposal. */
export function validateDocumentEmbedConfig(value: unknown): DocumentEmbedConfig | null {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) return null;
  const v = value as Record<string, unknown>;
  if (Object.keys(v).length !== keys.length || Object.keys(v).some(key => !keys.includes(key)) ||
    (v.sizing !== 'responsive' && v.sizing !== 'fixed') || !dimension(v.width, 320) || !dimension(v.height, 240) ||
    typeof v.title !== 'string' || v.title.length < 1 || v.title.length > 255 || !v.title.trim() || /[\u0000-\u001f\u007f-\u009f]/.test(v.title) || !chrome(v.chrome)) return null;
  return { sizing: v.sizing, width: v.width, height: v.height, title: v.title, chrome: v.chrome };
}

/** Presentation flags do not change Link authorization or analytics eligibility. */
export function documentEmbedUrl(base: string, path: DocumentLinkPath, appearance: DocumentEmbedChrome): string {
  const parsed = new URL(base);
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname !== '/' ||
    ![parsed.origin, parsed.origin + '/'].includes(base) || !chrome(appearance)) throw new Error('This embed URL is invalid.');
  return `${parsed.origin}${publicLinkPath(path)}?embed=1&chrome=${appearance}`;
}

function attribute(value: string): string {
  return value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);
}

export function documentEmbedSnippet(base: string, path: DocumentLinkPath, proposal: DocumentEmbedConfig): string {
  const config = validateDocumentEmbedConfig(proposal);
  if (!config) throw new Error('This embed configuration is invalid.');
  const size = config.sizing === 'responsive'
    ? 'style="width:100%;height:auto;aspect-ratio:16 / 9;min-height:240px;border:0;"'
    : `width="${config.width}" height="${config.height}" style="border:0;"`;
  return `<iframe src="${attribute(documentEmbedUrl(base, path, config.chrome))}" title="${attribute(config.title)}" ${size} loading="lazy" referrerpolicy="no-referrer"></iframe>`;
}

const id = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;

/** Exact shell classification limits the authenticated same-origin framing exception. */
export function parseDocumentPreviewPath(pathname: string): DocumentPreviewScope | null {
  const match = /^\/_preview\/documents\/([^/]+)\/links\/([^/]+)$/.exec(pathname);
  if (!match || !id.test(match[1]!) || !id.test(match[2]!)) return null;
  return { contentId: match[1]!, linkId: match[2]! };
}

export function documentPreviewPath(scope: DocumentPreviewScope): string {
  if (!id.test(scope.contentId) || !id.test(scope.linkId)) throw new Error('This preview scope is invalid.');
  return `/_preview/documents/${scope.contentId}/links/${scope.linkId}`;
}
