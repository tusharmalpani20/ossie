import type { ComponentProps } from "react";
import type { DocumentDraft } from "@ossie/shared";
import { DraftLabelFields } from "./DraftLabelFields";

/** Draft labels have one inline owner; selection only changes block details. */
export function DocumentEditorDraftFields({ draft, ...fields }: ComponentProps<typeof DraftLabelFields> & { draft: DocumentDraft }) {
  return <div className="document-editor-draft-fields">
    <h2 className="sr-only" lang={draft.locale}>{draft.title || "Untitled Document"}</h2>
    <DraftLabelFields {...fields} inlineDraft />
  </div>;
}
