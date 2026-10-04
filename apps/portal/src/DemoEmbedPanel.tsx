import { ContentEmbedPanel, type ContentEmbedPanelProps } from "./ContentEmbedPanel";

export type DemoEmbedPanelProps = Omit<Extract<ContentEmbedPanelProps, { contentKind: "demo" }>, "contentKind">;

/** Demo embeds use the isolated authenticated Demo viewer, excluding public analytics. */
export function DemoEmbedPanel(props: DemoEmbedPanelProps) {
  return <ContentEmbedPanel {...props} contentKind="demo" />;
}
