import * as Y from "yjs";
import {
  createDemoHighlight, createDemoTextNote, getDemoTextNoteBody, type DemoHighlightInput,
  type DemoHighlightPlacement, type DemoTextNoteInput, type DocumentCrop,
} from "@ossie/shared";
import { ApiError } from "../core";

type Highlight = Pick<DemoHighlightInput, "title" | "rect"> & Partial<Omit<DemoHighlightInput, "title" | "rect">>;
type TextCallout = DemoTextNoteInput & { body: string };

function requireVisibleRect(rect: DemoHighlightInput["rect"], crop?: DocumentCrop) {
  if (crop && (rect.x < crop.x || rect.y < crop.y ||
      rect.x + rect.width > crop.x + crop.width || rect.y + rect.height > crop.y + crop.height)) {
    throw new ApiError(422, "This overlay lies outside the saved screenshot view.");
  }
}

export function createMcpDemoHighlight(
  doc: Y.Doc, id: string, input: Highlight, placement: DemoHighlightPlacement, origin: object, crop?: DocumentCrop,
) {
  const { title, rect, tooltip = "", style = "outline", intensity = "medium", color = "highlight" } = input;
  requireVisibleRect(rect, crop);
  return createDemoHighlight(doc, id, { title, rect, tooltip, style, intensity, color }, placement, origin).highlight;
}

export function createMcpDemoTextCallout(
  doc: Y.Doc, id: string, input: TextCallout, placement: DemoHighlightPlacement, origin: object, crop?: DocumentCrop,
) {
  const { title, rect, body } = input;
  requireVisibleRect(rect, crop);
  const { note } = createDemoTextNote(doc, id, { title, rect }, placement, origin);
  if (body) doc.transact(() => {
    // The trusted native builder creates one empty Markdown element as the Note's body.
    const markdown = getDemoTextNoteBody(doc, id).get(0) as Y.XmlElement;
    markdown.insert(0, [new Y.XmlText(body)]);
  }, origin);
  return { ...note, body: { ...note.body, content: [{ type: "markdown" as const, text: body }] } };
}
