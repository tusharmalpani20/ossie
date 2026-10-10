import type { TransactionSQL } from "bun";
import type { DemoRestoreMedia } from "@ossie/shared";
import { unavailableContent } from "./content-validation";
import { collaborationScratch } from "./collaboration-store";
import { verifiedLibraryScreenshot } from "./document-screenshot";
import type { MediaStorage } from "./media-storage";

export async function verifyDemoRestoreMedia(tx: TransactionSQL, storage: MediaStorage, projectId: string,
  historyId: string, snapshot: ReturnType<typeof collaborationScratch>): Promise<DemoRestoreMedia> {
  if (snapshot.draft.kind !== "demo") throw unavailableContent();
  const chapters = snapshot.chapters;
  const positions = new Map<string, readonly [number, number]>();
  chapters.forEach((parent, chapter) => parent.chapter.screens.forEach((screen, index) => positions.set(screen.id, [chapter, index])));
  function position(record: (typeof snapshot.screens)[number]) {
    return positions.get(record.id) ?? [chapters.length, snapshot.screens.indexOf(record)] as const;
  }
  function label(record: (typeof snapshot.screens)[number]) {
    const chapter = chapters.find(parent => parent.chapter.screens.some(screen => screen.id === record.id));
    const title = `“${record.screen.title}”`;
    if (!chapter) return `Retained Screen record ${snapshot.screens.indexOf(record) + 1}: ${title}`;
    const position = chapter.chapter.screens.findIndex(screen => screen.id === record.id) + 1;
    // Record ordinal disambiguates legal duplicate Chapter names; retain full text.
    return `Chapter “${chapter.chapter.title}” (record ${chapters.indexOf(chapter) + 1}) · Screen ${position}: ${title}${record.deleted || chapter.deleted ? " · retained hidden" : ""}`;
  }
  const locations = new Map<string, typeof snapshot.screens>();
  if (snapshot.draft.cover) locations.set(snapshot.draft.cover.assetId, []);
  // Native retained records include hidden Screens and hidden Chapter children.
  // Each distinct original is decoded once, but every recorded geometry is checked.
  for (const record of snapshot.screens) {
    if ('cardKind' in record.screen) continue;
    locations.set(record.screen.assetId, [...(locations.get(record.screen.assetId) ?? []), record]);
  }
  const missing: DemoRestoreMedia["missing"] = [];
  for (const [assetId, screens] of [...locations].sort(([a], [b]) => a.localeCompare(b))) {
    let available = false;
    const claim = (await tx`SELECT a.id FROM media_assets a WHERE a.id=${assetId} AND a.project_id=${projectId}
      AND EXISTS(SELECT 1 FROM media_references r WHERE r.asset_id=a.id AND r.project_id=${projectId}
        AND r.reference_kind='history' AND r.reference_id=${historyId}) FOR UPDATE OF a`)[0];
    if (claim) {
      try {
        const original = await verifiedLibraryScreenshot(tx, storage, projectId, assetId);
        available = screens.every(record => !('cardKind' in record.screen) && record.screen.width === original.width && record.screen.height === original.height);
      } catch { /* Return only authorized Screen labels, never storage paths. */ }
    }
    // Native records are ID-sorted; report missing originals in their retained
    // Chapter/Screen order instead of the random order of generated identities.
    if (!available) missing.push({ assetId, screenTitles: [...(snapshot.draft.cover?.assetId === assetId ? ["Demo cover"] : []),
      ...[...screens].sort((a, b) => { const left = position(a), right = position(b); return left[0] - right[0] || left[1] - right[1]; }).map(label)] });
  }
  return { required: locations.size, available: locations.size - missing.length, missing };
}
