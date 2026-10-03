import { decodeMediaImage } from "./media-image";
import type { TransactionSQL } from "bun";
import { createHash } from "node:crypto";
import type { DocumentAnnotationStep, DocumentStep, DocumentDraft, DocumentHistoryContext } from "@ossie/shared";
import { ApiError, type Session } from "./core";
import { contentAccess } from "./content-store";
import { unavailableContent } from "./content-validation";
import { collaborationScratch, lockedDraft, type LockedCollaborationDraft } from "./collaboration-store";
import { readMediaFile, type MediaStorage } from "./media-storage";
export async function screenshotAuthority(tx: TransactionSQL, auth: Session, id: string) {
    // Shared tenant/Project ordering precedes current-generation and receipt reads.
    await contentAccess(tx, auth, id);
    const current = (await tx `SELECT generation FROM contents WHERE id=${id}`)[0];
    const row = await lockedDraft(tx, auth, id, current.generation);
    if (row.kind !== "document")
        throw unavailableContent();
    return row;
}
export function screenshotCurrent(row: LockedCollaborationDraft, id: string) {
    const draft = collaborationScratch(new Uint8Array(row.encoded_state)).draft;
    if (draft.kind !== "document")
        throw unavailableContent();
    const content: DocumentHistoryContext = { id, projectId: row.project_id, kind: "document", title: draft.title, revision: row.revision, generation: row.generation };
    return { content, draft, stateBase64: Buffer.from(row.encoded_state).toString("base64") };
}
/** Status absence needs a retained Step, even if a peer removed its image. */
/** Status-only lookup admits hidden records without enabling screenshot mutations. */
export function retainedStep(state: Uint8Array, id: string): DocumentStep {
    const record = collaborationScratch(state).steps.find(record => record.id === id);
    if (!record) throw unavailableContent();
    return record.step;
}
export function documentStep(draft: DocumentDraft, id: string): DocumentStep {
    const block = draft.sections.flatMap(section => section.blocks).find(block => block.id === id);
    if (!block || block.type !== "step") throw unavailableContent();
    return block;
}
export function screenshotStep(draft: DocumentDraft, id: string): DocumentAnnotationStep {
    const block = documentStep(draft, id);
    if (block.assetId === null) throw unavailableContent();
    return { id: block.id, title: block.title, assetId: block.assetId, annotations: block.annotations,
        altText: block.altText, decorative: block.decorative === true, ...(block.crop ? { crop: block.crop } : {}) };
}
export function screenshotBaseline(value: DocumentAnnotationStep) {
    return { annotations: value.annotations, altText: value.altText, decorative: value.decorative, ...(value.crop ? { crop: value.crop } : {}) };
}
export async function protectedScreenshot(tx: TransactionSQL, storage: MediaStorage, row: LockedCollaborationDraft, id: string, target: DocumentAnnotationStep) {
    const asset = (await tx `SELECT width,height,original_key,byte_size::float8 AS size,sha256 FROM media_assets a WHERE a.id=${target.assetId} AND a.project_id=${row.project_id}
    AND EXISTS(SELECT 1 FROM media_references r WHERE r.asset_id=a.id AND r.project_id=${row.project_id} AND r.reference_kind='draft' AND r.reference_id=${id}) FOR UPDATE OF a`)[0];
    if (asset && Number.isSafeInteger(asset.size) && asset.size > 0 && /^[0-9a-f]{64}$/i.test(asset.sha256)) {
        try {
            const bytes = await readMediaFile(storage, asset.original_key, asset.size);
            if (bytes.length === asset.size && createHash("sha256").update(bytes).digest("hex") === asset.sha256.toLowerCase())
                return { bytes, width: asset.width as number, height: asset.height as number };
        }
        catch { /* Private paths never leave this boundary. */ }
    }
    throw new ApiError(409, "This Step's protected screenshot is unavailable. Recover its original image before editing it.");
}

export async function verifiedLibraryScreenshot(tx: TransactionSQL, storage: MediaStorage, projectId: string, assetId: string) {
    // Destinations may be unused Library assets. Never require an existing Draft
    // claim, and never read the old screenshot as a replacement precondition.
    const asset = (await tx `SELECT id::text,title,alt_text AS "altText",mime_type AS "mimeType",width,height,
      filename,original_key,byte_size::float8 AS size,sha256 FROM media_assets WHERE project_id=${projectId} AND id=${assetId} FOR UPDATE`)[0];
    if (!asset)
        throw new ApiError(404, "This Library screenshot is unavailable.");
    if (!Number.isSafeInteger(asset.size) || asset.size < 1 || !/^[0-9a-f]{64}$/i.test(asset.sha256))
        throw new ApiError(409, "The chosen screenshot's original is unavailable.");
    let bytes: Buffer;
    try {
        bytes = await readMediaFile(storage, asset.original_key, asset.size);
    }
    catch {
        throw new ApiError(409, "The chosen screenshot's original is unavailable.");
    }
    if (bytes.length !== asset.size)
        throw new ApiError(409, "The chosen screenshot's original is unavailable.");
    if (createHash("sha256").update(bytes).digest("hex") !== asset.sha256.toLowerCase())
        throw new ApiError(409, "The chosen screenshot's original is unavailable.");
    // Reuse complete accepted-format decoding and oriented dimensions. Retained
    // byte_size is authoritative even when today's upload cap is lower.
    const decoded = await decodeMediaImage(bytes, asset.mimeType, asset.filename);
    if (decoded.width !== asset.width || decoded.height !== asset.height)
        throw new ApiError(409, "The chosen screenshot's retained dimensions are unavailable.");
    return { id: asset.id as string, title: asset.title as string, width: asset.width as number,
        height: asset.height as number, mimeType: asset.mimeType as string, altText: asset.altText as string };
}
