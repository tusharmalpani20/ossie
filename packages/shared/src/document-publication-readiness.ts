import type { DocumentDraft, DraftBodyBlock } from "./draft-types";

export type DocumentPublicationReadinessIssue =
  | { code: "title-required"; location: { field: "title" } }
  | { code: "content-required"; location: { field: "sections" } };

export type DocumentPublicationReadiness = {
  ready: boolean;
  issues: DocumentPublicationReadinessIssue[];
  counts: {
    sectionCount: number;
    blockCount: number;
    stepCount: number;
    /** Distinct visible originals, rather than the number of image occurrences. */
    mediaCount: number;
    substantiveBlockCount: number;
  };
  assetIds: string[];
};

function hasProse(block: DraftBodyBlock): boolean {
  if (block.type === "markdown") return block.text.trim().length > 0;
  if (block.type === "paragraph" || block.type === "heading") {
    return block.content.some(
      (inline) => inline.type === "text" && inline.text.trim().length > 0,
    );
  }
  return block.content.some((item) => item.content.some(hasProse));
}

/** Accepts the decoded visible projection; retained native records are intentionally absent. */
export function documentPublicationReadiness(
  draft: DocumentDraft,
): DocumentPublicationReadiness {
  const counts = {
    sectionCount: draft.sections.length,
    blockCount: 0,
    stepCount: 0,
    mediaCount: 0,
    substantiveBlockCount: 0,
  };
  const assets = new Set<string>();
  if (draft.cover) assets.add(draft.cover.assetId);
  for (const section of draft.sections) {
    for (const block of section.blocks) {
      counts.blockCount++;
      switch (block.type) {
        case "step":
          counts.stepCount++;
          if (block.assetId !== null) assets.add(block.assetId);
          if (block.title.trim()) counts.substantiveBlockCount++;
          break;
        case "header":
          if (block.title.trim()) counts.substantiveBlockCount++;
          break;
        case "gif":
          assets.add(block.assetId);
          counts.substantiveBlockCount++;
          break;
        case "text":
        case "tip":
        case "alert":
          if (block.body.content.some(hasProse)) counts.substantiveBlockCount++;
          break;
        case "divider":
          break;
      }
    }
  }
  const assetIds = [...assets].sort();
  counts.mediaCount = assetIds.length;
  const issues: DocumentPublicationReadinessIssue[] = [];
  if (!draft.title.trim())
    issues.push({ code: "title-required", location: { field: "title" } });
  if (!counts.substantiveBlockCount)
    issues.push({ code: "content-required", location: { field: "sections" } });
  return { ready: issues.length === 0, issues, counts, assetIds };
}
