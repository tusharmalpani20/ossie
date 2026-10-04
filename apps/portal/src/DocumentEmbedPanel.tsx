import { ContentEmbedPanel, type ContentEmbedPanelProps } from "./ContentEmbedPanel";

export type DocumentEmbedPanelProps = Omit<Extract<ContentEmbedPanelProps, { contentKind: "document" }>, "contentKind">;

/** The Document wrapper fixes its preview and handshake without widening its callers. */
export function DocumentEmbedPanel(props: DocumentEmbedPanelProps) {
  return <ContentEmbedPanel {...props} contentKind="document" />;
}
