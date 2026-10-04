import { ContentShareDialog, type ContentShareDialogCommonProps } from "./ContentShareDialog";
import type { DocumentPublication } from "@ossie/shared";
import { useDocumentLinks } from "./useDocumentLinks";

export type DocumentShareDialogProps = ContentShareDialogCommonProps & { publication?: DocumentPublication };

/** A fixed hook boundary preserves the Document controller across dialog/tab changes. */
export function DocumentShareDialog(props: DocumentShareDialogProps) {
  const links = useDocumentLinks({ ...props, onBusyChange: undefined });
  return <ContentShareDialog {...props} contentKind="document" links={links} />;
}
