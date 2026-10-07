import { documentIconSequences } from "./document-icon-data";

const icons = new Set(documentIconSequences);

/** Preserve exact authored Unicode; qualification and complete sequences are pinned
 * so browser/server Unicode versions cannot disagree about saved icon validity. */
export function isDocumentIcon(value: unknown): value is string | null {
  return value === null || typeof value === "string" && value.length <= 64 && icons.has(value);
}
