import { useEffect, useRef, useState } from "react";
import { ContentShareDialog, type ContentShareDialogCommonProps } from "./ContentShareDialog";
import type { DemoPublication, DemoPublicationDetail } from "@ossie/shared";
import { useDemoLinks } from "./useDemoLinks";
import { PrivateDemoReader } from "./PrivateDemoReader";
import { readPrivateDemoPublication } from "./private-demo-publication";
import { api, ApiError } from "./api";
import { contentError } from "./content-types";

export type DemoShareDialogProps = ContentShareDialogCommonProps & { publication?: DemoPublication };

/** Returning from a version preview preserves the selected version and Link form. */
export function DemoShareDialog(props: DemoShareDialogProps) {
  const links = useDemoLinks({ ...props, onBusyChange: undefined });
  const [preview, setPreview] = useState<DemoPublicationDetail | null>(null);
  const [reading, setReading] = useState(false), [error, setError] = useState("");
  const request = useRef<AbortController | null>(null), invoker = useRef<HTMLElement | null>(null);
  useEffect(() => {
    setPreview(null); setReading(false); setError("");
    return () => { request.current?.abort(); request.current = null; };
  }, [props.open, props.contentId, props.projectId]);
  async function read(id: string) {
    const expected = [props.publication, ...(links.review?.publications ?? [])].find(copy => copy?.id === id);
    if (!expected || reading) return;
    request.current?.abort();
    const controller = new AbortController(); request.current = controller;
    invoker.current = document.activeElement as HTMLElement;
    setReading(true); setError("");
    try {
      const detail = await readPrivateDemoPublication(expected, controller.signal);
      if (request.current === controller && !controller.signal.aborted) setPreview(detail);
    } catch (failure) {
      if (request.current !== controller || controller.signal.aborted) return;
      if (failure instanceof ApiError && [401, 404].includes(failure.status)) props.onAccessLost();
      else setError(contentError(failure));
    } finally { if (request.current === controller && !controller.signal.aborted) setReading(false); }
  }
  return <>
    <ContentShareDialog {...props} open={props.open && !preview} contentKind="demo" links={links}
      onPreviewPublication={id => void read(id)} publicationPreviewLoading={reading} publicationPreviewError={error} />
    {preview && <PrivateDemoReader contentId={props.contentId} projectId={props.projectId}
      draft={preview.draft} publication={preview.publication} context="publication" returnLabel="Back to Share"
      onClose={() => setPreview(null)} onAccessLost={() => { setPreview(null); props.onAccessLost(); }}
      onFailure={async () => { await api(`/api/contents/${encodeURIComponent(props.contentId)}/publications/${encodeURIComponent(preview.publication.id)}`); return true; }}
      finalFocus={() => invoker.current?.isConnected ? invoker.current : null} />}
  </>;
}
