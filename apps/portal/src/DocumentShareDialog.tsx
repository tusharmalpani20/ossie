import { useEffect, useRef, useState } from "react";
import { ContentShareDialog, type ContentShareDialogCommonProps } from "./ContentShareDialog";
import { validateDocumentPublicationOperation, type DocumentPublication, type DocumentPublicationDetail } from "@ossie/shared";
import { useDocumentLinks } from "./useDocumentLinks";
import { PrivateDocumentReader } from "./PrivateDocumentReader";
import { api, ApiError } from "./api";
import { publicationDraftDigest } from "./document-publication-source";
import { contentError } from "./content-types";

export type DocumentShareDialogProps = ContentShareDialogCommonProps & { publication?: DocumentPublication };

/** Keep the Share form mounted so returning from a preview retains its selected version. */
export function DocumentShareDialog(props: DocumentShareDialogProps) {
  const links = useDocumentLinks({ ...props, onBusyChange: undefined });
  const [preview, setPreview] = useState<DocumentPublicationDetail | null>(null);
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const sequence = useRef(0);
  const previewTrigger = useRef<HTMLElement | null>(null);
  useEffect(() => {
    setPreview(null); setError(""); setReading(false);
    return () => { sequence.current++; };
  }, [props.contentId, props.projectId, props.open]);
  async function read(id: string) {
    const request = ++sequence.current;
    previewTrigger.current = document.activeElement as HTMLElement;
    setReading(true); setError("");
    try {
      const detail = await api<DocumentPublicationDetail>(`/api/contents/${encodeURIComponent(props.contentId)}/publications/${encodeURIComponent(id)}`);
      const copy = validateDocumentPublicationOperation({ operationId: "00000000-0000-4000-8000-000000000000", publication: detail.publication }).publication;
      if (copy.id !== id || copy.contentId !== props.contentId || copy.projectId !== props.projectId || detail.draft.kind !== 'document'
        || detail.draft.title !== copy.title || detail.draft.summary !== copy.summary
        || await publicationDraftDigest(JSON.stringify(detail.draft)) !== copy.source.draftDigest)
        throw new Error('The published version could not be confirmed.');
      if (request === sequence.current) setPreview(detail);
    } catch (failure) {
      if (request !== sequence.current) return;
      if (failure instanceof ApiError && [401, 404].includes(failure.status)) props.onAccessLost();
      else setError(contentError(failure));
    } finally { if (request === sequence.current) setReading(false); }
  }
  return <>
    <ContentShareDialog {...props} open={props.open && !preview} contentKind="document" links={links}
      publicationPreviewError={error} publicationPreviewLoading={reading}
      onPreviewPublication={id => { if (!reading) void read(id); }} />
    {preview && <PrivateDocumentReader contentId={props.contentId} projectId={props.projectId}
      draft={preview.draft} publication={preview.publication} context="publication" publicationAppearance returnLabel="Back to Share" error=""
      mediaUrl={(assetId, variant) => `/api/projects/${encodeURIComponent(props.projectId)}/media/${encodeURIComponent(assetId)}/${variant}`}
      onMediaFailure={async () => { await api(`/api/contents/${encodeURIComponent(props.contentId)}/publications/${encodeURIComponent(preview.publication.id)}`); return true; }}
      onAccessLost={() => { setPreview(null); props.onAccessLost(); }} onClose={() => setPreview(null)}
      finalFocus={() => previewTrigger.current?.isConnected ? previewTrigger.current : null} />}
  </>;
}
