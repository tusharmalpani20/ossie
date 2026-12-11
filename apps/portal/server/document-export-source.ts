import { createHash } from 'node:crypto';
import type { SQL, TransactionSQL } from 'bun';
import { decodeDraft, documentExportThemes, appearanceFontPairIds, documentPublicationReadiness, type DocumentDraft,
  type DocumentExportProposal, type DocumentExportTheme } from '@ossie/shared';
import { ApiError, assertCurrentSession, authenticatedMutation, type Session } from './core';
import { projectAccess } from './projects';
import { readStoredDocumentPublication } from './document-publications';
import { verifiedLibraryScreenshot } from './document-screenshot';
import { readMediaFile, type MediaStorage } from './media-storage';
import { extensionDigest } from './extension-protocol';
import { DocumentExportLimitError, type DocumentExportLimits } from './document-export-limits';
import type { DocumentExportInput } from './document-export-input';

export type DocumentExportScope = { id: string; projectId: string; organizationId: string; generation: number; revision: number;
  draftGeneration: number; draftRevision: number; schemaVersion: number; state: Uint8Array; savedAt: Date; theme: DocumentExportTheme; fontPair: DocumentExportInput['fontPair'] };
export type DocumentExportActor = { assertCurrent(tx: TransactionSQL): Promise<void> };
const unavailable = () => new ApiError(404, 'This Document is unavailable.');
const exportDate = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' });
export function assertExportNotAborted(signal: AbortSignal) {
  if (signal.aborted) throw new ApiError(408, 'Export preparation was cancelled.');
}
export async function readDocumentExportAppearance(tx: TransactionSQL, organizationId: string) {
  const organization = (await tx`SELECT publication_theme,publication_font_pair FROM organizations WHERE id=${organizationId}`)[0];
  if (!organization || !documentExportThemes.includes(organization.publication_theme)
    || !appearanceFontPairIds.includes(organization.publication_font_pair)) throw unavailable();
  return { theme: organization.publication_theme as DocumentExportTheme,
    fontPair: organization.publication_font_pair as DocumentExportInput['fontPair'] };
}
async function authority(tx: TransactionSQL, auth: Session, id: string): Promise<DocumentExportScope> {
  if ((await tx`SELECT kind FROM sessions WHERE id=${auth.id}`)[0]?.kind !== 'portal') throw new ApiError(401, 'Sign in to continue.');
  const found = (await tx`SELECT project_id::text FROM contents WHERE id=${id}`)[0];
  if (!found) throw unavailable();
  const project = await projectAccess(tx, auth, found.project_id);
  const row = (await tx`SELECT c.id::text,c.project_id::text AS "projectId",c.organization_id::text AS "organizationId",
    c.generation,c.revision,d.generation AS "draftGeneration",d.revision AS "draftRevision",d.schema_version AS "schemaVersion",
    d.encoded_state AS state,c.updated_at AS "savedAt" FROM contents c JOIN content_drafts d ON d.content_id=c.id AND d.project_id=c.project_id
    WHERE c.id=${id} AND c.project_id=${project.id} AND c.kind='document' AND c.deleted_at IS NULL FOR UPDATE OF c,d`)[0];
  if (!row || row.organizationId !== project.organizationId || row.schemaVersion !== 1
    || row.generation !== row.draftGeneration || row.revision !== row.draftRevision) throw unavailable();
  return { ...row, ...await readDocumentExportAppearance(tx, row.organizationId) } as DocumentExportScope;
}
function savedDraft(scope: DocumentExportScope): DocumentDraft {
  try { const draft = decodeDraft(new Uint8Array(scope.state)); if (draft.kind !== 'document') throw Error(); return draft; }
  catch { throw unavailable(); }
}
function draftSource(scope: DocumentExportScope, draft: DocumentDraft) {
  return { kind: 'draft' as const, generation: scope.generation, revision: scope.revision, draftDigest: extensionDigest(JSON.stringify(draft)) };
}
export async function reviewDocumentExport(db: SQL, auth: Session, id: string, signal: AbortSignal) {
  return authenticatedMutation(db, auth, async tx => {
    assertExportNotAborted(signal);
    const scope = await authority(tx, auth, id), draft = savedDraft(scope);
    const row = (await tx`SELECT id::text FROM document_publications WHERE content_id=${id} AND project_id=${scope.projectId} ORDER BY published_at DESC,id DESC LIMIT 1`)[0];
    const publication = row ? (await readStoredDocumentPublication(tx, scope, row.id)).publication : null;
    await assertCurrentSession(tx, auth); assertExportNotAborted(signal);
    return { content: { id, projectId: scope.projectId, title: draft.title },
      draft: { source: draftSource(scope, draft), title: draft.title, savedAt: scope.savedAt.toISOString() },
      publication, publicationTheme: scope.theme, publicationFontPair: scope.fontPair, canExportDraft: true as const };
  });
}
async function sourceAssets(tx: TransactionSQL, storage: MediaStorage, scope: DocumentExportScope, actor: DocumentExportActor, draft: DocumentDraft,
  proposal: DocumentExportProposal, limits: DocumentExportLimits, signal: AbortSignal): Promise<DocumentExportInput['assets']> {
  const ids = documentPublicationReadiness(draft).assetIds;
  if (ids.length > limits.maxAssets) throw new DocumentExportLimitError();
  const referenceKind = proposal.source.kind === 'publication' ? 'publication' : 'draft';
  const referenceId = proposal.source.kind === 'publication' ? proposal.source.publicationId : scope.id;
  let total = Buffer.byteLength(JSON.stringify(draft));
  if (total > limits.maxInputBytes) throw new DocumentExportLimitError();
  // All sizes and claims are checked before reading any original into memory.
  for (const assetId of ids) {
    assertExportNotAborted(signal);
    const row = (await tx`SELECT a.byte_size::float8 AS size FROM media_assets a WHERE a.id=${assetId} AND a.project_id=${scope.projectId}
      AND EXISTS(SELECT 1 FROM media_references r WHERE r.project_id=${scope.projectId} AND r.asset_id=a.id
      AND r.reference_kind=${referenceKind} AND r.reference_id=${referenceId}) FOR UPDATE OF a`)[0];
    if (!row || !Number.isSafeInteger(row.size) || row.size < 1) throw new ApiError(422, 'A referenced image is unavailable. Review the selected Document source and its media.');
    total += row.size;
    if (!Number.isSafeInteger(total) || total > limits.maxInputBytes) throw new DocumentExportLimitError();
  }
  const assets: DocumentExportInput['assets'] = [];
  for (const assetId of ids) {
    assertExportNotAborted(signal);
    try {
      const verified = await verifiedLibraryScreenshot(tx, storage, scope.projectId, assetId);
      if (draft.sections.some(section => section.blocks.some(block => block.type === 'gif' && block.assetId === assetId))
        && verified.mimeType !== 'image/gif') throw Error();
      const row = (await tx`SELECT original_key,byte_size::float8 AS size,sha256 FROM media_assets WHERE project_id=${scope.projectId} AND id=${assetId}`)[0];
      const bytes = await readMediaFile(storage, row.original_key, row.size);
      // The verifier establishes MIME/full decode/oriented geometry; a fresh
      // retained read must still match its immutable bytes before packaging.
      if (bytes.length !== row.size || createHash('sha256').update(bytes).digest('hex') !== row.sha256.toLowerCase()) throw Error();
      assets.push({ id: assetId, mimeType: verified.mimeType, width: verified.width, height: verified.height, bytes });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) throw error;
      throw new ApiError(422, 'A referenced image is unavailable. Review the selected Document source and its media.');
    }
    await actor.assertCurrent(tx);
  }
  return assets;
}
// Final authority remains inside the transaction that pins the exact saved source
// and its media. Preparation never persists an output or authoring mutation.
export async function prepareDocumentExport<T>(db: SQL, storage: MediaStorage, auth: Session, id: string,
  proposal: DocumentExportProposal, limits: DocumentExportLimits, signal: AbortSignal,
  render: (input: DocumentExportInput) => Promise<T>): Promise<T> {
  return authenticatedMutation(db, auth, tx => prepareDocumentExportForActor(tx, storage,
    { assertCurrent: current => assertCurrentSession(current, auth) }, id, proposal, limits, signal, render,
    current => authority(current, auth, id)));
}

/** Shared source/media preparation; each caller owns its real credential and tenant locks. */
export async function prepareDocumentExportForActor<T>(tx: TransactionSQL, storage: MediaStorage, actor: DocumentExportActor,
  id: string, proposal: DocumentExportProposal, limits: DocumentExportLimits, signal: AbortSignal,
  render: (input: DocumentExportInput) => Promise<T>, authorize: (tx: TransactionSQL) => Promise<DocumentExportScope>): Promise<T> {
    assertExportNotAborted(signal);
    const scope = await authorize(tx);
    if (scope.id !== id) throw unavailable();
    if (scope.theme !== proposal.publicationTheme || scope.fontPair !== proposal.publicationFontPair)
      throw new ApiError(409, 'The publication appearance changed. Review the export again.');
    let draft: DocumentDraft, sourceLabel: string;
    if (proposal.source.kind === 'publication') {
      const copy = await readStoredDocumentPublication(tx, scope, proposal.source.publicationId);
      draft = copy.draft; sourceLabel = `Publication published ${exportDate.format(new Date(copy.publication.publishedAt))}`;
    } else {
      draft = savedDraft(scope);
      if (JSON.stringify(draftSource(scope, draft)) !== JSON.stringify(proposal.source))
        throw new ApiError(409, 'The saved Draft changed. Review the export again.');
      sourceLabel = `Unpublished saved Draft · ${exportDate.format(scope.savedAt)}`;
    }
    const assets = await sourceAssets(tx, storage, scope, actor, draft, proposal, limits, signal);
    await actor.assertCurrent(tx); assertExportNotAborted(signal);
    const result = await render({ draft, source: proposal.source, sourceLabel, theme: scope.theme, fontPair: scope.fontPair, options: proposal.options, assets });
    assertExportNotAborted(signal);
    const finalScope = await authorize(tx);
    if (finalScope.id !== scope.id || finalScope.projectId !== scope.projectId || finalScope.organizationId !== scope.organizationId) throw unavailable();
    if (!(await tx`SELECT id FROM contents WHERE id=${id} AND project_id=${scope.projectId} AND organization_id=${scope.organizationId}
      AND kind='document' AND deleted_at IS NULL`)[0]) throw unavailable();
    await actor.assertCurrent(tx); assertExportNotAborted(signal);
    return result;
}
