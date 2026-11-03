import type { ComponentProps } from "react";
import { DocumentCallout } from "./DocumentCallout";
import { DocumentBodyEditor } from "./DocumentBodyEditor";

type BodyEditorProps = ComponentProps<typeof DocumentBodyEditor>;
type BodyBinding = Pick<BodyEditorProps, "fragment" | "awareness" | "manager">;

/** Keeps the existing rich-body binding inside its optional semantic callout. */
export function DraftSelectedBodyEditor({ body, calloutType, ...editor }: {
  body: BodyBinding;
  calloutType?: "tip" | "alert";
} & Omit<BodyEditorProps, keyof BodyBinding>) {
  return <DocumentCallout type={calloutType} showLabel={false}>
    <DocumentBodyEditor key={editor.blockId} {...editor}
      fragment={body.fragment} awareness={body.awareness} manager={body.manager} />
  </DocumentCallout>;
}
