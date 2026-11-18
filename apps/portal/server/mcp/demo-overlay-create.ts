import * as Y from "yjs";
import {
  createDemoCta, createDemoGuide, createDemoHighlight, createDemoTextNote, editDraftGuideAppearance, editDraftLabel,
  getDemoTextNoteBody, type DemoCtaInput, type DemoGuideDestination, type DemoGuideInput, type DemoHighlightInput,
  type DemoHighlightPlacement, type DemoTextNoteInput, type DocumentCrop,
} from "@ossie/shared";
import { ApiError } from "../core";

type Highlight = Pick<DemoHighlightInput, "title" | "rect"> & Partial<Omit<DemoHighlightInput, "title" | "rect">>;
type TextCallout = DemoTextNoteInput & { body: string };

export function requireVisibleRect(rect: DemoHighlightInput["rect"], crop?: DocumentCrop) {
  if (crop && (rect.x < crop.x || rect.y < crop.y ||
      rect.x + rect.width > crop.x + crop.width || rect.y + rect.height > crop.y + crop.height)) {
    throw new ApiError(422, "This overlay lies outside the saved screenshot view.");
  }
}

export function requireVisiblePoint(point: DemoGuideInput["point"], crop?: DocumentCrop) {
  if (crop && (point.x < crop.x || point.y < crop.y ||
      point.x > crop.x + crop.width || point.y > crop.y + crop.height)) {
    throw new ApiError(422, "This Guide point lies outside the saved screenshot view.");
  }
}

export function createMcpDemoGuide(
  doc: Y.Doc, id: string, input: {
    title: string; accessibility_label?: string; instructions: string; point: DemoGuideInput["point"];
    appearance?: { placement: "auto" | "top" | "right" | "bottom" | "left"; pointer_visible: boolean };
  }, destination: DemoGuideDestination, placement: DemoHighlightPlacement, origin: object, crop?: DocumentCrop,
) {
  requireVisiblePoint(input.point, crop);
  const { guide } = createDemoGuide(doc, id, {
    title: input.title, accessibleText: input.accessibility_label ?? input.title, point: input.point, destination,
  }, { screenId: placement.screenId, previousGuideId: placement.previousOverlayId, nextGuideId: placement.nextOverlayId }, origin);
  editDraftLabel(doc, { type: "guide", id, field: "body" }, input.instructions, origin);
  const appearance = input.appearance && { placement: input.appearance.placement, pointerVisible: input.appearance.pointer_visible };
  const styled = appearance && editDraftGuideAppearance(doc, id, appearance, origin);
  return { ...guide, body: input.instructions, ...(styled ? { appearance } : {}) };
}

export function createMcpDemoCta(
  doc: Y.Doc, id: string, input: { title: string; accessibility_label?: string; rect: DemoCtaInput["rect"]; style?: DemoCtaInput["style"] },
  destination: DemoGuideDestination, placement: DemoHighlightPlacement, origin: object, crop?: DocumentCrop,
) {
  requireVisibleRect(input.rect, crop);
  return createDemoCta(doc, id, {
    title: input.title, accessibleText: input.accessibility_label ?? input.title, rect: input.rect, style: input.style ?? "primary", destination,
  }, placement, origin).cta;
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
