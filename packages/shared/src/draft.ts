import * as Y from "yjs";
import { ulid } from "ulid";
import type { DraftBootstrap, DraftKind, CaptureDraftInput, Draft } from "./draft-types";
import { validateDocumentAnnotations } from "./document-annotations";
import { DRAFT_MAX_ACTIONS, DRAFT_MAX_STATE_BYTES, draftDimension, draftId, draftPosition, draftSource, draftString, invalidDraft, materializeDraft } from "./draft-validation";
export { DraftValidationError, DRAFT_MAX_ACTIONS, DRAFT_MAX_STATE_BYTES, DRAFT_MAX_CANONICAL_BYTES } from "./draft-validation";

function text(value: string) { const result = new Y.Text(); result.insert(0, value); return result; }
function order(ids: string[]) { const result = new Y.Array<string>(); result.insert(0, ids); return result; }
function node(id: string, fields: Record<string, unknown>) { return new Y.Map<unknown>(Object.entries({ id, ...fields })); }
function header(kind: DraftKind, title: string, summary: string) {
  if (kind !== "document" && kind !== "demo") return invalidDraft();
  const name = draftString(title, 1, 255).trim(); if (!name) return invalidDraft();
  return { schemaVersion: 1, kind, title: text(name), summary: text(draftString(summary, 0, 2000)), cover: null };
}
function captureInput(input: CaptureDraftInput, kind: DraftKind): CaptureDraftInput {
  if (!input || typeof input !== "object" || Array.isArray(input)) return invalidDraft();
  const hasMarks = Object.hasOwn(input, "annotations");
  if (Object.keys(input).length !== (hasMarks ? 8 : 7) || Object.keys(input).some(key => !["assetId", "width", "height", "instruction", "altText", "sourceUrl", "click", "annotations"].includes(key)) || (hasMarks && kind !== "document")) return invalidDraft();
  if (!input.click || typeof input.click !== "object" || Array.isArray(input.click) || Object.keys(input.click).length !== 2 || Object.keys(input.click).some(key => !["x", "y"].includes(key))) return invalidDraft();
  const instruction = draftString(input.instruction, 1, 1000).trim(), altText = draftString(input.altText, 1, 1000).trim();
  if (!instruction || !altText) return invalidDraft();
  return { assetId: draftId(input.assetId), width: draftDimension(input.width), height: draftDimension(input.height), instruction, altText, sourceUrl: draftSource(input.sourceUrl), click: { x: draftPosition(input.click.x), y: draftPosition(input.click.y) },
    ...(hasMarks ? { annotations: validateDocumentAnnotations(input.annotations) } : {}) };
}
function bootstrap(kind: DraftKind, title: string, summary: string, actions: readonly CaptureDraftInput[]): DraftBootstrap {
  const doc = new Y.Doc();
  try {
    doc.transact(() => {
      const root = doc.getMap<unknown>("draft");
      for (const [key, value] of Object.entries(header(kind, title, summary))) root.set(key, value);
      const containerId = ulid();
      if (kind === "document") {
        const sections = new Y.Map<unknown>(), blocks = new Y.Map<unknown>();
        const blockIds = actions.map(action => {
          const id = ulid(), body = new Y.XmlFragment(); body.insert(0, [new Y.XmlElement("paragraph")]);
          const annotations = new Y.Array();
          if (action.annotations?.length) annotations.insert(0, action.annotations);
          blocks.set(id, node(id, { type: "step", title: text(action.instruction), body, sourceUrl: action.sourceUrl, assetId: action.assetId, altText: text(action.altText), annotations }));
          return id;
        });
        sections.set(containerId, node(containerId, { title: text("Workflow"), blockOrder: order(blockIds) }));
        root.set("locale", "en"); root.set("icon", null); root.set("tags", new Y.Array()); root.set("sectionOrder", order([containerId])); root.set("sections", sections); root.set("blocks", blocks);
      } else {
        const chapters = new Y.Map<unknown>(), screens = new Y.Map<unknown>(), overlays = new Y.Map<unknown>();
        const screenIds = actions.map((action, index) => {
          const id = ulid(), overlayId = ulid();
          overlays.set(overlayId, node(overlayId, { type: "guide", title: text(action.instruction), body: new Y.Text(), accessibleText: text(action.instruction), point: new Y.Map<unknown>(Object.entries(action.click)), trigger: "click", enabled: true, destination: new Y.Map<unknown>([["type", index === actions.length - 1 ? "finish" : "next"]]) }));
          screens.set(id, node(id, { title: text(action.instruction), assetId: action.assetId, altText: text(action.altText), width: action.width, height: action.height, fit: "contain", overlayOrder: order([overlayId]) }));
          return id;
        });
        chapters.set(containerId, node(containerId, { title: text("Workflow"), screenOrder: order(screenIds) }));
        root.set("chapterOrder", order([containerId])); root.set("chapters", chapters); root.set("screens", screens); root.set("overlays", overlays);
      }
    });
    const state = Y.encodeStateAsUpdate(doc);
    // Derive the projection from committed-format bytes, not a separate JSON seed.
    return { state, canonical: decodeDraft(state) };
  } finally { doc.destroy(); }
}
export function buildBlankDraft(kind: DraftKind, title: string, summary: string): DraftBootstrap { return bootstrap(kind, title, summary, []); }
export function buildCaptureDraft(kind: DraftKind, title: string, summary: string, actions: readonly CaptureDraftInput[]): DraftBootstrap {
  if (!Array.isArray(actions) || !actions.length || actions.length > DRAFT_MAX_ACTIONS) return invalidDraft();
  return bootstrap(kind, title, summary, actions.map(action => captureInput(action, kind)));
}
export function decodeDraft(state: Uint8Array): Draft {
  if (!(state instanceof Uint8Array) || !state.byteLength || state.byteLength > DRAFT_MAX_STATE_BYTES) return invalidDraft();
  const doc = new Y.Doc();
  try { Y.applyUpdate(doc, state); return materializeDraft(doc); }
  catch { return invalidDraft(); }
  finally { doc.destroy(); }
}
