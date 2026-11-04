import { documentBlockName } from "./document-block-name";
import { documentContentsBlockLabel } from './document-contents-summary';
import { DRAFT_BODY_MAX_CHARACTERS } from "@ossie/shared";
import type {
  Draft,
  DraftLabelPath,
  DocumentBlockPlacement,
  DocumentAnnotation,
  DocumentCrop,
  DocumentGif,
} from "@ossie/shared";
export type Field = {
  path: DraftLabelPath;
  label: string;
  value: string;
  maximum: number;
  optional?: boolean;
};
export type Group = {
  id: string;
  title: string;
  contentsLabel?: string;
  fields: Field[];
  blockId?: string;
  divider?: boolean;
  gif?: DocumentGif;
  headerTitle?: string;
  calloutType?: "tip" | "alert";
  anchor?: DocumentBlockPlacement;
  assetId?: string | null;
  altText?: string;
  decorative?: boolean;
  annotations?: DocumentAnnotation[];
  crop?: DocumentCrop;
};
export function groups(draft: Draft): Group[] {
  const result: Group[] = [
    {
      id: "draft",
      title: "Draft details",
      fields: [
        {
          path: { type: "draft", field: "title" },
          label: "Draft title",
          value: draft.title,
          maximum: 255,
        },
        {
          path: { type: "draft", field: "summary" },
          label: "Summary",
          value: draft.summary,
          maximum: 2000,
          optional: true,
        },
      ],
    },
  ];
  const group = (type: "section" | "chapter", id: string, title: string) =>
    result.push({
      id,
      title: `${type === "section" ? "Section" : "Chapter"}: ${title}`,
      fields: [
        {
          path: { type, id, field: "title" },
          label: `${type === "section" ? "Section" : "Chapter"} title`,
          value: title,
          maximum: 255,
        },
      ],
    });
  const item = (
    type: "step" | "screen",
    id: string,
    title: string,
    altText: string | undefined,
    position: number,
  ) =>
    result.push({
      id,
      title: `${type === "step" ? "Step" : "Screen"} ${position}: ${title}`,
      fields: [
        {
          path: { type, id, field: "title" },
          label: `${type === "step" ? "Step" : "Screen"} title`,
          value: title,
          maximum: 1000,
        },
        ...(altText === undefined ? [] : [{
          path: { type, id, field: "altText" as const },
          label: type === "screen" ? "Screen alt text" : "Image alt text",
          value: altText,
          maximum: 1000,
        }]),
      ],
    });
  let position = 0;
  if (draft.kind === "document")
    for (const section of draft.sections) {
      group("section", section.id, section.title);
      result[result.length - 1]!.anchor = {
        sectionId: section.id,
        previousBlockId: null,
        nextBlockId: section.blocks[0]?.id ?? null,
      };
      for (const [index, block] of section.blocks.entries()) {
        if (block.type === "step")
          item("step", block.id, block.title, block.altText, ++position);
        else if (block.type === "gif") result.push({ id: block.id, title: "GIF block", fields: [], gif: block });
        else if (block.type === "divider") result.push({ id: block.id, title: "Divider block", fields: [], divider: true });
        else if (block.type === "header") result.push({
          id: block.id, title: documentBlockName(block), headerTitle: block.title,
          fields: [{ path: { type: "header", id: block.id, field: "title" }, label: "Header title", value: block.title, maximum: 1000 }]
        });
        else result.push({
          id: block.id, title: documentBlockName(block), fields: [],
          ...(block.type === "tip" || block.type === "alert" ? { calloutType: block.type } : {})
        });
        if (block.type === "step" && block.assetId === null)
          result[result.length - 1]!.fields = result[
            result.length - 1
          ]!.fields.filter((field) => field.path.field !== "altText");
        if (block.type === "step" && block.assetId !== null && block.decorative)
          result[result.length - 1]!.fields.find(
            (field) => field.path.field === "altText",
          )!.optional = true;
        Object.assign(result[result.length - 1]!, {
          contentsLabel: documentContentsBlockLabel(block, index + 1),
          blockId: block.id,
          anchor: {
            sectionId: section.id,
            previousBlockId: block.id,
            nextBlockId: section.blocks[index + 1]?.id ?? null,
          },
          ...(block.type === "step"
            ? {
              assetId: block.assetId,
              altText: block.altText,
              decorative: block.decorative === true,
              annotations: block.annotations,
              crop: block.crop,
            }
            : {}),
        });
      }
    }
  else
    for (const chapter of draft.chapters) {
      group("chapter", chapter.id, chapter.title);
      for (const screen of chapter.screens) {
        item("screen", screen.id, screen.title, "cardKind" in screen ? undefined : screen.altText, ++position);
        for (const guide of screen.overlays)
          result.push({
            id: guide.id,
            title: `${guide.type === "text" ? "Text note" : guide.type === "highlight" ? "Highlight" : guide.type === "cta" ? "CTA" : "Guide"}: ${guide.title}`,
            // Highlight settings use reviewed Save; Text note Name uses native autosave.
            fields: guide.type === "highlight" ? [] : guide.type === "text" ? [
              {path:{type:"text-note",id:guide.id,field:"title"},label:"Name",value:guide.title,maximum:1000},
            ] : guide.type === "cta" ? [
              {path:{type:"cta",id:guide.id,field:"title"},label:"Button text",value:guide.title,maximum:1000},
              {path:{type:"cta",id:guide.id,field:"accessibleText"},label:"Accessible name",value:guide.accessibleText,maximum:1000},
            ] : [
              {
                path: { type: "guide", id: guide.id, field: "title" },
                label: "Guide title",
                value: guide.title,
                maximum: 1000,
              },
              {
                path: { type: "guide", id: guide.id, field: "body" },
                label: "Guide body",
                value: guide.body,
                maximum: DRAFT_BODY_MAX_CHARACTERS,
                optional: true,
              },
              {
                path: { type: "guide", id: guide.id, field: "accessibleText" },
                label: "Guide accessible text",
                value: guide.accessibleText,
                maximum: 1000,
              },
            ],
          });
      }
    }
  return result;
}
