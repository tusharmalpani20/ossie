import type { DocumentDraft, DocumentExportOptions, DocumentExportSource, DocumentExportTheme } from '@ossie/shared';

/** Verified saved source and visible originals shared by each packaged format. */
export type DocumentExportInput = {
  draft: DocumentDraft;
  source: DocumentExportSource;
  sourceLabel: string;
  theme: DocumentExportTheme;
  options: DocumentExportOptions;
  assets: { id: string; mimeType: string; width: number; height: number; bytes: Uint8Array }[];
};
