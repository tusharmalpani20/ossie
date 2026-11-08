import { isDocumentIcon } from "./document-icon";
import {materializeDemoCardScreen} from './demo-card-model';
import {DRAFT_BODY_MAX_CHARACTERS} from './draft-body-validation';
import {validateDemoGuideDestination, validateDemoCtaDestination} from './demo-guide-destination';
import * as Y from "yjs";
import { validateDocumentAnnotations, validateDocumentCrop } from "./document-annotations";
import { materializeDraftBody } from "./draft-body-validation";
import type { Draft, DocumentStep, DocumentText, DocumentCallout, DocumentHeader, DocumentDivider, DocumentGif, DocumentGifInput, DocumentSection, DemoGuide, DemoCta, DemoCtaRect, DemoHighlight, DemoTextNote, DemoHighlightRect, DemoOverlay, DemoScreen, DemoScreenInput, DemoChapter, DemoChapterInput } from "./draft-types";

export const DRAFT_MAX_ACTIONS = 200;
export const DRAFT_MAX_STATE_BYTES = 2 * 1024 * 1024;
export const DRAFT_MAX_CANONICAL_BYTES = 1024 * 1024;
export class DraftValidationError extends Error {
  constructor() { super("This Draft structure is invalid or exceeds the supported limits."); this.name = "DraftValidationError"; }
}
export function invalidDraft(): never { throw new DraftValidationError(); }
export function draftId(value: unknown): string {
  if (typeof value !== "string" || !/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(value)) return invalidDraft();
  return value;
}
export function draftString(value: unknown, min: number, max: number): string {
  if (typeof value !== "string" || value.length < min || value.length > max || value.includes("\0")) return invalidDraft();
  return value;
}
export function draftPosition(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1) return invalidDraft();
  return value;
}
export function draftDimension(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1 || value > 32768) return invalidDraft();
  return value;
}
export function draftSource(value: unknown): string | null {
  if (value === null) return null;
  const source = draftString(value, 1, 2048);
  try {
    const url = new URL(source);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) return invalidDraft();
    return source;
  } catch { return invalidDraft(); }
}
function map(value: unknown, fields?: readonly string[]): Y.Map<unknown> {
  if (!(value instanceof Y.Map)) return invalidDraft();
  if (fields && (value.size !== fields.length || [...value.keys()].some(key => !fields.includes(key)))) return invalidDraft();
  return value;
}
function array(value: unknown): Y.Array<unknown> {
  if (!(value instanceof Y.Array) || value.length > DRAFT_MAX_ACTIONS) return invalidDraft();
  return value;
}
function text(value: unknown, min: number, max: number): string {
  if (!(value instanceof Y.Text)) return invalidDraft();
  // Plain labels must not carry invisible rich-text formatting or embedded data.
  if (value.toDelta().some((part: { insert?: unknown; attributes?: Record<string, unknown> }) => typeof part.insert !== "string" || part.attributes && Object.keys(part.attributes).length)) return invalidDraft();
  const result = draftString(value.toString(), min, max);
  if (min > 0 && !result.trim()) return invalidDraft();
  return result;
}
function literal(value: unknown, expected: unknown) { if (value !== expected) invalidDraft(); }
/** A cover is a copied plain image reference, never a URL or native container. */
export function validateDraftCover(value: unknown): import("./draft-types").DraftCover | null {
  if (value === null) return null;
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) return invalidDraft();
  const keys = Reflect.ownKeys(value);
  if (keys.some(key => typeof key !== "string" || !["assetId", "altText", "decorative"].includes(key)) ||
    !Object.hasOwn(value, "assetId") || !Object.hasOwn(value, "altText") ||
    keys.some(key => !Object.hasOwn(Object.getOwnPropertyDescriptor(value, key)!, "value"))) return invalidDraft();
  const input = value as Record<string, unknown>;
  const assetId = draftId(input.assetId), altText = input.altText;
  if (typeof altText !== "string" || altText.length > 1000 || altText.includes("\0") || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(altText)) return invalidDraft();
  if (Object.hasOwn(input, "decorative") && input.decorative !== true || input.decorative !== true && !altText.trim()) return invalidDraft();
  return {assetId, altText, ...(input.decorative === true ? {decorative:true as const} : {})};
}

/** Exact pinned emoji literal; no trimming or engine-dependent Unicode membership. */
export function validateDocumentIcon(value: unknown): string | null {
  if (!isDocumentIcon(value)) return invalidDraft();
  return value;
}

/** Saved language tags are canonical and never treated as executable locale data. */
function documentLocale(value: unknown): string {
  if (typeof value !== "string" || !value.length || value.length > 80 || !/^[A-Za-z0-9-]+$/.test(value)) return invalidDraft();
  try {
    if (Intl.getCanonicalLocales(value)[0] !== value) return invalidDraft();
  } catch { return invalidDraft(); }
  return value;
}
function documentTags(values: unknown): string[] {
  if (!Array.isArray(values)) return invalidDraft();
  if (values.length > 20) return invalidDraft();
  const tags = Array.from(values, value => {
    const tag = draftString(value, 1, 80);
    if (tag !== tag.trim() || /[\u0000-\u001f\u007f-\u009f]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(tag)) return invalidDraft();
    return tag;
  });
  if (new Set(tags).size !== tags.length) return invalidDraft();
  return tags;
}
export function validateDocumentMetadata(value: unknown): import("./draft-types").DocumentMetadata {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== 2 || Object.keys(value).some(key => key !== "locale" && key !== "tags")) return invalidDraft();
  const fields = value as Record<string, unknown>;
  return { locale: documentLocale(fields.locale), tags: documentTags(fields.tags) };
}
function ordered(value: unknown, records: Y.Map<unknown>): string[] {
  const ids = array(value).toArray().map(draftId);
  if (new Set(ids).size !== ids.length || ids.some(id => !records.has(id))) return invalidDraft();
  return ids;
}
function records(value: unknown): Y.Map<unknown> {
  const result = map(value);
  if (result.size > DRAFT_MAX_ACTIONS) return invalidDraft();
  for (const id of result.keys()) draftId(id);
  return result;
}
function ensureUsed(records: Y.Map<unknown>, used: Set<string>) {
  if (records.size !== used.size || [...records.keys()].some(id => !used.has(id))) invalidDraft();
}


/** A Divider has no native payload or presentation options. */
export function materializeDocumentDivider(id: string, value: unknown): DocumentDivider {
  const candidate = map(value), divider = map(value, ["id", "type", ...(candidate.has("deleted") ? ["deleted"] : [])]);
  literal(divider.get("id"), draftId(id)); literal(divider.get("type"), "divider");
  if (divider.has("deleted") && typeof divider.get("deleted") !== "boolean") return invalidDraft();
  return {id, type:"divider"};
}

/** Headers have only a retained native title, never a fabricated rich body. */
export function materializeDocumentHeader(id: string, value: unknown): DocumentHeader {
  const candidate = map(value);
  const header = map(value, ["id", "type", "title", ...(candidate.has("deleted") ? ["deleted"] : [])]);
  literal(header.get("id"), draftId(id)); literal(header.get("type"), "header");
  if (header.has("deleted") && typeof header.get("deleted") !== "boolean") return invalidDraft();
  const title = text(header.get("title"), 1, 1000);
  if (!title.trim() || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(title)) return invalidDraft();
  return { id, type: "header", title };
}

/** Retained Step records share the same strict payload rules as visible Steps. */
export function materializeDocumentStep(id: string, value: unknown): DocumentStep {
  const candidate = map(value);
  const block = map(value, [
    "id", "type", "title", "body", "sourceUrl", "assetId", "altText", "annotations",
    ...(candidate.has("deleted") ? ["deleted"] : []),
    ...(candidate.has("decorative") ? ["decorative"] : []),
    ...(candidate.has("crop") ? ["crop"] : [])
  ]);
  literal(block.get("id"), draftId(id)); literal(block.get("type"), "step");
  if (block.has("deleted") && typeof block.get("deleted") !== "boolean") return invalidDraft();
  if (block.has("decorative") && block.get("decorative") !== true) return invalidDraft();
  const decorative = block.get("decorative") === true;
  const assetId = block.get("assetId") === null ? null : draftId(block.get("assetId"));
  const annotations = validateDocumentAnnotations(array(block.get("annotations")).toArray());
  const step: DocumentStep = {
    id, type: "step", title: text(block.get("title"), 1, 1000),
    body: materializeDraftBody(block.get("body")), sourceUrl: draftSource(block.get("sourceUrl")),
    assetId, altText: text(block.get("altText"), decorative || assetId === null ? 0 : 1, 1000), annotations,
    ...(decorative ? { decorative: true as const } : {}),
    ...(block.has("crop") ? { crop: validateDocumentCrop(block.get("crop")) } : {})
  };
  if (assetId === null && (annotations.length || block.has("crop") || block.has("decorative"))) return invalidDraft();
  if (!step.title.trim() || assetId !== null && !decorative && !step.altText.trim()) return invalidDraft();
  return step;
}

export function validateDocumentGifInput(value: unknown): DocumentGifInput {
  if (!value || typeof value !== "object" || Array.isArray(value)) return invalidDraft();
  const input = value as Record<string, unknown>;
  if (Object.keys(input).some(key => !["assetId", "altText", "decorative"].includes(key)) || !Object.hasOwn(input, "assetId") || !Object.hasOwn(input, "altText")) return invalidDraft();
  const assetId = draftId(input.assetId), altText = input.altText;
  if (typeof altText !== "string" || altText.length > 1000 || altText.includes("\0") || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(altText)) return invalidDraft();
  if (Object.hasOwn(input, "decorative") && input.decorative !== true) return invalidDraft();
  if (input.decorative !== true && !altText.trim()) return invalidDraft();
  return { assetId, altText, ...(input.decorative === true ? { decorative: true as const } : {}) };
}
export function materializeDocumentGif(id: string, value: unknown): DocumentGif {
  const block = map(value);
  map(block, ["id", "type", "assetId", "altText", ...(block.has("decorative") ? ["decorative"] : []), ...(block.has("deleted") ? ["deleted"] : [])]);
  literal(block.get("id"), draftId(id)); literal(block.get("type"), "gif");
  if (block.has("deleted") && typeof block.get("deleted") !== "boolean") return invalidDraft();
  return { id, type: "gif", ...validateDocumentGifInput({ assetId: block.get("assetId"), altText: block.get("altText"), ...(block.has("decorative") ? { decorative: block.get("decorative") } : {}) }) };
}

/** Library-created labels normalize once; retained native labels preserve their text. */
export function validateDemoScreenInput(value: unknown): DemoScreenInput {
  if (!value || typeof value !== "object" || Array.isArray(value)) return invalidDraft();
  const raw = value as Record<string, unknown>;
  if (Object.keys(raw).length !== 3 || Object.keys(raw).some(key => !["assetId", "title", "altText"].includes(key))) return invalidDraft();
  const label = (value: unknown) => {
    const result = draftString(value, 1, 1000).trim();
    if (!result || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(result)) return invalidDraft();
    return result;
  };
  return {assetId: draftId(raw.assetId), title: label(raw.title), altText: label(raw.altText)};
}
export function validateDemoChapterInput(value: unknown): DemoChapterInput {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== 1 || !Object.hasOwn(value, "title")) return invalidDraft();
  const title = draftString((value as {title:unknown}).title, 1, 255).trim();
  if (!title || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(title)) return invalidDraft();
  return {title};
}
export function materializeDemoChapter(id: string, value: unknown, screens: Y.Map<unknown>, overlays: Y.Map<unknown>): DemoChapter {
  const candidate = map(value), chapter = map(value, ["id", "title", "screenOrder", ...(candidate.has("deleted") ? ["deleted"] : [])]);
  literal(chapter.get("id"), draftId(id));
  if (chapter.has("deleted") && typeof chapter.get("deleted") !== "boolean") return invalidDraft();
  const title = text(chapter.get("title"), 1, 255);
  if (/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(title)) return invalidDraft();
  const ids = ordered(chapter.get("screenOrder"), screens);

  return {id, title, screens: ids.map(screenId => materializeDemoScreen(screenId, screens.get(screenId), overlays))};
}
export function materializeDemoGuide(id: string, value: unknown): DemoGuide {
    const candidate = map(value), managed = candidate.has("deleted") || candidate.has("screenId");
    const overlay = map(value, ["id", "type", "title", "body", "accessibleText", "point", "trigger", "enabled", "destination", ...demoGuideAppearanceKeys(candidate), ...(managed ? ["screenId", "deleted"] : [])]);
    if (managed && (typeof overlay.get("deleted") !== "boolean" || !overlay.has("screenId"))) return invalidDraft();
    if (managed) draftId(overlay.get("screenId"));
    literal(overlay.get("id"), id); literal(overlay.get("type"), "guide"); literal(overlay.get("trigger"), "click"); literal(overlay.get("enabled"), true);
    const storedBody = overlay.get("body");
    if (storedBody instanceof Y.XmlText) return invalidDraft();
    const body = storedBody === "" ? "" : text(storedBody, 0, DRAFT_BODY_MAX_CHARACTERS);
    if (/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(body)) return invalidDraft();
    for (const key of ["title", "accessibleText"]) if (/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(text(overlay.get(key),1,1000))) return invalidDraft();
    const point = map(overlay.get("point"), ["x", "y"]), destination = map(overlay.get("destination"));
    const resolved = validateDemoGuideDestination(Object.fromEntries(destination));
    const placement = overlay.get('bubblePlacement'), pointerVisible = overlay.get('pointerVisible');
    if (overlay.has('bubblePlacement') && !['top', 'right', 'bottom', 'left'].includes(placement as string) || overlay.has('pointerVisible') && pointerVisible !== false) return invalidDraft();
    return {id: id, type: "guide", title: text(overlay.get("title"), 1, 1000), body, accessibleText: text(overlay.get("accessibleText"), 1, 1000), point: {x: draftPosition(point.get("x")), y: draftPosition(point.get("y"))}, trigger: "click", enabled: true, destination: resolved,
      ...(overlay.has('bubblePlacement') || overlay.has('pointerVisible') ? { appearance: { placement: (placement ?? 'auto') as NonNullable<DemoGuide['appearance']>['placement'], pointerVisible: pointerVisible !== false } } : {})} satisfies DemoGuide;
}
function demoGuideAppearanceKeys(guide: Y.Map<unknown>) { return ['bubblePlacement', 'pointerVisible'].filter(key => guide.has(key)); }
/** Rectangles are source-relative; decoding never repairs retained geometry. */
export function validateDemoCtaRect(value: unknown): DemoCtaRect {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return invalidDraft();
  const r = value as Record<string, unknown>;
  if (Object.keys(r).length !== 4 || Object.keys(r).some(key => !['x','y','width','height'].includes(key))) return invalidDraft();
  const x = draftPosition(r.x), y = draftPosition(r.y), width = draftPosition(r.width), height = draftPosition(r.height);
  if (!width || !height || x + width > 1 || y + height > 1) return invalidDraft();
  return { x, y, width, height };
}
export function materializeDemoCta(id: string, value: unknown): DemoCta {
  const cta = map(value, ['id','type','title','accessibleText','rect','trigger','enabled','destination','style','screenId','deleted']);
  literal(cta.get('id'), draftId(id)); literal(cta.get('type'), 'cta'); literal(cta.get('trigger'), 'click'); literal(cta.get('enabled'), true);
  draftId(cta.get('screenId')); if (typeof cta.get('deleted') !== 'boolean') return invalidDraft();
  const title = text(cta.get('title'), 1, 1000), accessibleText = text(cta.get('accessibleText'), 1, 1000);
  for (const label of [title, accessibleText]) if (/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(label)) return invalidDraft();
  const rect = validateDemoCtaRect(Object.fromEntries(map(cta.get('rect'), ['x','y','width','height'])));
  const destination = validateDemoCtaDestination(Object.fromEntries(map(cta.get('destination'))));
  const style = cta.get('style'); if (style !== 'primary' && style !== 'neutral') return invalidDraft();
  return { id, type: 'cta', title, accessibleText, rect, trigger: 'click', enabled: true, destination, style };
}
/** Unicode scalar limits apply to Highlight labels; malformed UTF-16 never survives decoding. */
export function validateDemoHighlightText(value: unknown, tooltip: boolean): string {
  const result = draftString(value, tooltip ? 0 : 1, tooltip ? 8000 : 2000);
  if ([...result].length > (tooltip ? 4000 : 1000) || (!tooltip && !result.trim()) ||
      /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(result)) return invalidDraft();
  return result;
}
export function validateDemoHighlightRect(value: unknown): DemoHighlightRect {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Reflect.ownKeys(value).length !== 4 ||
      Reflect.ownKeys(value).some(key => typeof key !== 'string' || !['x','y','width','height'].includes(key))) return invalidDraft();
  return validateDemoCtaRect(value);
}
export function materializeDemoHighlight(id: string, value: unknown): DemoHighlight {
  const overlay = map(value, ['id','type','title','tooltip','rect','style','intensity','color','enabled','screenId','deleted']);
  literal(overlay.get('id'), draftId(id)); literal(overlay.get('type'), 'highlight'); literal(overlay.get('enabled'), true);
  draftId(overlay.get('screenId')); if (typeof overlay.get('deleted') !== 'boolean') return invalidDraft();
  if (overlay.get('title') instanceof Y.XmlText || overlay.get('tooltip') instanceof Y.XmlText) return invalidDraft();
  const title = validateDemoHighlightText(text(overlay.get('title'), 1, 2000), false);
  const tooltip = validateDemoHighlightText(text(overlay.get('tooltip'), 0, 8000), true);
  const rect = validateDemoHighlightRect(Object.fromEntries(map(overlay.get('rect'), ['x','y','width','height'])));
  const style = overlay.get('style'), intensity = overlay.get('intensity'), color = overlay.get('color');
  if (style !== 'outline' && style !== 'scrim' || intensity !== 'low' && intensity !== 'medium' && intensity !== 'high' ||
      color !== 'primary' && color !== 'highlight') return invalidDraft();
  return {id, type:'highlight', title, tooltip, rect, style, intensity, color, enabled:true};
}
/** Notes retain rich XML and permanent ownership even when absent from Screen order. */
export function materializeDemoTextNote(id: string, value: unknown): DemoTextNote {
  const overlay = map(value, ['id','type','title','body','rect','enabled','screenId','deleted']);
  literal(overlay.get('id'), draftId(id)); literal(overlay.get('type'), 'text'); literal(overlay.get('enabled'), true);
  draftId(overlay.get('screenId')); if (typeof overlay.get('deleted') !== 'boolean') return invalidDraft();
  if (overlay.get('title') instanceof Y.XmlText) return invalidDraft();
  const title = validateDemoHighlightText(text(overlay.get('title'), 1, 2000), false);
  const body = materializeDraftBody(overlay.get('body'));
  const rect = validateDemoHighlightRect(Object.fromEntries(map(overlay.get('rect'), ['x','y','width','height'])));
  return { id, type: 'text', title, body, rect, enabled: true };
}
export function materializeDemoOverlay(id: string, value: unknown): DemoOverlay {
  const type = map(value).get('type');
  if (type === 'text') return materializeDemoTextNote(id, value);
  if (type === 'highlight') return materializeDemoHighlight(id, value);
  return type === 'cta' ? materializeDemoCta(id, value) : materializeDemoGuide(id, value);
}
function demoOverlayKeys(overlay: Y.Map<unknown>) {
  if (overlay.get('type') === 'text') return ['type','title','body','rect','enabled','screenId','deleted'];
  if (overlay.get('type') === 'highlight') return ['type','title','tooltip','rect','style','intensity','color','enabled','screenId','deleted'];
  return overlay.get('type') === 'cta'
    ? ['type','title','accessibleText','rect','trigger','enabled','destination','style','screenId','deleted']
    : ['type','title','body','accessibleText','point','trigger','enabled','destination',...demoGuideAppearanceKeys(overlay),...(overlay.has('deleted') || overlay.has('screenId') ? ['screenId','deleted'] : [])];
}
export function materializeDemoScreen(id: string, value: unknown, overlayRecords: Y.Map<unknown>): DemoScreen {
  const candidate = map(value);
  if (candidate.has('cardKind')) return materializeDemoCardScreen(id, candidate, overlayRecords);
  const screen = map(value, ["id", "title", "assetId", "altText", "width", "height", "fit", "overlayOrder", ...(candidate.has("deleted") ? ["deleted"] : []), ...(candidate.has("crop") ? ["crop"] : [])]);
  literal(screen.get("id"), draftId(id)); literal(screen.get("fit"), "contain");
  if (screen.has("deleted") && typeof screen.get("deleted") !== "boolean") return invalidDraft();
  const label = (value: unknown) => {
    const result = text(value, 1, 1000);
    if (/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(result)) return invalidDraft();
    return result;
  };
  const overlays = ordered(screen.get("overlayOrder"), overlayRecords).map(overlayId => materializeDemoOverlay(overlayId, overlayRecords.get(overlayId)));
  return {id, title: label(screen.get("title")), assetId: draftId(screen.get("assetId")), altText: label(screen.get("altText")), width: draftDimension(screen.get("width")), height: draftDimension(screen.get("height")), fit: "contain", overlays,
    // Legacy Screens keep the same field order and omission; reads never store defaults.
    ...(screen.has("crop") ? { crop: validateDocumentCrop(screen.get("crop")) } : {})};
}

/** Strict initial schema: future editor node types require deliberate additions here. */
export function materializeDraft(doc: Y.Doc): Draft {
  if (doc.share.size !== 1 || !doc.share.has("draft")) return invalidDraft();
  const root = doc.getMap<unknown>("draft");
  const kind = root.get("kind");
  if (kind !== "document" && kind !== "demo") return invalidDraft();
  map(root, kind === "document"
    ? ["schemaVersion", "kind", "title", "summary", "locale", "cover", "icon", "tags", "sectionOrder", "sections", "blocks"]
    : ["schemaVersion", "kind", "title", "summary", "cover", "chapterOrder", "chapters", "screens", "overlays"]);
  literal(root.get("schemaVersion"), 1); const cover = validateDraftCover(root.get("cover"));
  const title = text(root.get("title"), 1, 255), summary = text(root.get("summary"), 0, 2000);
  if (!title.trim()) return invalidDraft();
  const used = new Set<string>();
  const node = (id: string, container: Y.Map<unknown>, fields: readonly string[]) => {
    if (used.has(id)) return invalidDraft();
    used.add(id);
    const result = map(container.get(id), ["id", ...fields]); literal(result.get("id"), id);
    return result;
  };
  let result: Draft;
  const inactiveScreens: DemoScreen[] = [];
  const inactiveGuides: DemoOverlay[] = [];
  const inactiveChapters: DemoChapter[] = [];
  const inactiveSteps: DocumentStep[] = [];
  const inactiveText: DocumentText[] = [];
  const inactiveCallouts: DocumentCallout[] = [];
  const inactiveHeaders: DocumentHeader[] = [];
  const inactiveGifs: DocumentGif[] = [];
  const inactiveDividers: DocumentDivider[] = [];
  const inactiveSections: {id:string;title:string;blocks:string[]}[] = [];
  if (kind === "document") {
    const locale = documentLocale(root.get("locale")), icon = validateDocumentIcon(root.get("icon"));
    const tags = documentTags(array(root.get("tags")).toArray()), sectionRecords = records(root.get("sections")), blockRecords = records(root.get("blocks"));
    const sectionIds = ordered(root.get("sectionOrder"), sectionRecords);
    if (!sectionIds.length) return invalidDraft();
    const usedSections = new Set(sectionIds), usedBlocks = new Set<string>();
    // Hidden Sections retain their title and complete ordered unit. They stay
    // validated and bounded just like visible authoring state.
    for (const [id, value] of sectionRecords) {
      const candidate = map(value);
      if (!candidate.has("deleted")) continue;
      if (typeof candidate.get("deleted") !== "boolean") return invalidDraft();
      if (candidate.get("deleted") !== true) continue;
      const section = node(id, sectionRecords, ["title", "blockOrder", "deleted"]);
      const order = ordered(section.get("blockOrder"), blockRecords);
      inactiveSections.push({id, title:text(section.get("title"), 1, 255), blocks:order});
      usedSections.add(id);
    }
    // Hidden Text, Step and callout insertions retain their nested identities.
    // Every payload remains validated and bounded outside the public projection.
    for (const [blockId, value] of blockRecords) {
      const candidate = map(value);
      if (!candidate.has("deleted")) continue;
      if (!["text", "step", "tip", "alert", "header", "divider", "gif"].includes(candidate.get("type") as string) || typeof candidate.get("deleted") !== "boolean") return invalidDraft();
      if (candidate.get("deleted") !== true) continue;
      if (candidate.get("type") === "gif") {
        const gif = node(blockId, blockRecords, ["type", "assetId", "altText", ...(candidate.has("decorative") ? ["decorative"] : []), "deleted"]);
        inactiveGifs.push(materializeDocumentGif(blockId, gif)); usedBlocks.add(blockId); continue;
      }
      if (candidate.get("type") === "divider") {
        const divider = node(blockId, blockRecords, ["type", "deleted"]);
        inactiveDividers.push(materializeDocumentDivider(blockId, divider));
        usedBlocks.add(blockId); continue;
      }
      if (candidate.get("type") === "header") {
        node(blockId, blockRecords, ["type", "title", "deleted"]);
        inactiveHeaders.push(materializeDocumentHeader(blockId, candidate));
        usedBlocks.add(blockId);
        continue;
      }
      if (candidate.get("type") === "step") {
        const step = materializeDocumentStep(blockId, candidate);
        node(blockId, blockRecords, [...candidate.keys()].filter(key => key !== "id"));
        inactiveSteps.push(step); usedBlocks.add(blockId); continue;
      }
      const block = node(blockId, blockRecords, ["type", "body", "deleted"]);
      usedBlocks.add(blockId);
      if (candidate.get("type") === "text") inactiveText.push({ id: blockId, type: "text", body: materializeDraftBody(block.get("body")) });
      else inactiveCallouts.push({ id: blockId, type: candidate.get("type") as "tip" | "alert", body: materializeDraftBody(block.get("body")) });
    }
    // A hidden Section retains its exact ordered unit. Children are validated
    // once above; ownership prevents active exposure or another hidden owner.
    const hiddenOwners = new Set<string>();
    for (const section of inactiveSections) {
      const order = ordered(map(sectionRecords.get(section.id)).get("blockOrder"), blockRecords);
      for (const id of order) {
        const block = map(blockRecords.get(id));
        if (block.get("deleted") !== true || !usedBlocks.has(id) || hiddenOwners.has(id)) return invalidDraft();
        hiddenOwners.add(id);
      }
    }
    const sections = sectionIds.map(id => {
      const candidate = map(sectionRecords.get(id));
      const section = node(id, sectionRecords, candidate.has("deleted") ? ["title", "blockOrder", "deleted"] : ["title", "blockOrder"]);
      const blocks = ordered(section.get("blockOrder"), blockRecords).map(blockId => {
        const candidate = map(blockRecords.get(blockId));
        const type = candidate.get("type");
        if (!["step", "text", "tip", "alert", "header", "divider", "gif"].includes(type as string)) return invalidDraft();
        if (type === "gif") {
          const gif = node(blockId, blockRecords, ["type", "assetId", "altText", ...(candidate.has("decorative") ? ["decorative"] : []), ...(candidate.has("deleted") ? ["deleted"] : [])]);
          usedBlocks.add(blockId); return materializeDocumentGif(blockId, gif);
        }
        if (type === "divider") {
          const divider = node(blockId, blockRecords, candidate.has("deleted") ? ["type", "deleted"] : ["type"]);
          usedBlocks.add(blockId); return materializeDocumentDivider(blockId, divider);
        }
        if (type === "header") {
          const header = node(blockId, blockRecords, candidate.has("deleted") ? ["type", "title", "deleted"] : ["type", "title"]);
          usedBlocks.add(blockId);
          return materializeDocumentHeader(blockId, header);
        }
        const block = node(blockId, blockRecords, type === "step" ? ["type", "title", "body", "sourceUrl", "assetId", "altText", "annotations", ...(candidate.has("decorative") ? ["decorative"] : []), ...(candidate.has("crop") ? ["crop"] : []), ...(candidate.has("deleted")?["deleted"]:[])] : candidate.has("deleted") ? ["type", "body", "deleted"] : ["type", "body"]);
        usedBlocks.add(blockId);
        if (type === "text" || type === "tip" || type === "alert") return { id: blockId, type, body: materializeDraftBody(block.get("body")) } satisfies DocumentText | DocumentCallout;
        return materializeDocumentStep(blockId, block);
      });
      return { id, title: text(section.get("title"), 1, 255), blocks };
    });
    ensureUsed(sectionRecords, usedSections); ensureUsed(blockRecords, usedBlocks);
    result = { schemaVersion: 1, kind, title, summary, locale, cover, icon, tags, sections };
  } else {
    const chapterRecords = records(root.get("chapters")), screenRecords = records(root.get("screens")), overlayRecords = records(root.get("overlays"));
    const chapterIds = ordered(root.get("chapterOrder"), chapterRecords);
    if (!chapterIds.length) return invalidDraft();
    const usedScreens = new Set<string>(), usedOverlays = new Set<string>();
    for (const [id, value] of overlayRecords) {
      const candidate = map(value);
      if (candidate.get("deleted") !== true) continue;
      const guide = node(id, overlayRecords, demoOverlayKeys(candidate));
      if (!screenRecords.has(draftId(guide.get("screenId")))) return invalidDraft();
      inactiveGuides.push(materializeDemoOverlay(id, guide)); usedOverlays.add(id);
    }
    const visitScreen = (screenId: string) => {
      const candidate = map(screenRecords.get(screenId));
      const screen = node(screenId, screenRecords, candidate.has('cardKind')
        ? ['title','cardKind','body','overlayOrder','deleted']
        : ["title", "assetId", "altText", "width", "height", "fit", "overlayOrder", ...(candidate.has("deleted") ? ["deleted"] : []), ...(candidate.has("crop") ? ["crop"] : [])]);
      usedScreens.add(screenId);
      for (const overlayId of ordered(screen.get("overlayOrder"), overlayRecords)) {
        const guide = map(overlayRecords.get(overlayId));
        node(overlayId, overlayRecords, demoOverlayKeys(guide));
        if (guide.get("deleted") === true || guide.has("screenId") && guide.get("screenId") !== screenId) return invalidDraft();
        usedOverlays.add(overlayId);
      }
      return materializeDemoScreen(screenId, screen, overlayRecords);
    };
    for (const [id, value] of screenRecords) {
      const screen = map(value);
      if (screen.has("deleted") && typeof screen.get("deleted") !== "boolean") return invalidDraft();
      if (screen.get("deleted") === true) inactiveScreens.push(visitScreen(id));
    }
    const usedChapters = new Set<string>();
    for (const [id, value] of chapterRecords) {
      const candidate = map(value);
      if (candidate.get("deleted") === true) {
        node(id, chapterRecords, ["title", "screenOrder", "deleted"]);
        inactiveChapters.push(materializeDemoChapter(id, candidate, screenRecords, overlayRecords));
        usedChapters.add(id);
      }
    }
    const hiddenOwners = new Set<string>();
    for (const chapter of inactiveChapters) {
      for (const screen of chapter.screens) {
        if ((screenRecords.get(screen.id) as Y.Map<unknown>).get("deleted") !== true || !usedScreens.has(screen.id) || hiddenOwners.has(screen.id)) return invalidDraft();
        hiddenOwners.add(screen.id);
      }
    }
    // Owned children are included in their retained Chapter's canonical bytes.
    for (let i = inactiveScreens.length - 1; i >= 0; i--) if (hiddenOwners.has(inactiveScreens[i]!.id)) inactiveScreens.splice(i, 1);
    const chapters = chapterIds.map(id => {
      const candidate = map(chapterRecords.get(id));
      const chapter = node(id, chapterRecords, ["title", "screenOrder", ...(candidate.has("deleted") ? ["deleted"] : [])]);
      materializeDemoChapter(id, chapter, screenRecords, overlayRecords);
      usedChapters.add(id);
      const screens = ordered(chapter.get("screenOrder"), screenRecords).map(visitScreen);
      return { id, title: text(chapter.get("title"), 1, 255), screens };
    });
    ensureUsed(chapterRecords, usedChapters); ensureUsed(screenRecords, usedScreens); ensureUsed(overlayRecords, usedOverlays);

    result = { schemaVersion: 1, kind, title, summary, cover, chapters };
  }
  const encoder = new TextEncoder();
  const inactiveBytes = (inactiveGuides.length ? encoder.encode(JSON.stringify(inactiveGuides)).byteLength : 0) + (inactiveChapters.length ? encoder.encode(JSON.stringify(inactiveChapters)).byteLength : 0) + (inactiveScreens.length ? encoder.encode(JSON.stringify(inactiveScreens)).byteLength : 0) + (inactiveGifs.length ? encoder.encode(JSON.stringify(inactiveGifs)).byteLength : 0) + (inactiveDividers.length ? encoder.encode(JSON.stringify(inactiveDividers)).byteLength : 0) + (inactiveHeaders.length ? encoder.encode(JSON.stringify(inactiveHeaders)).byteLength : 0) + (inactiveText.length ? encoder.encode(JSON.stringify(inactiveText)).byteLength : 0)
    + (inactiveSections.length ? encoder.encode(JSON.stringify(inactiveSections)).byteLength : 0)
    + (inactiveCallouts.length ? encoder.encode(JSON.stringify(inactiveCallouts)).byteLength : 0)
    + (inactiveSteps.length ? encoder.encode(JSON.stringify(inactiveSteps)).byteLength : 0);
  if (encoder.encode(JSON.stringify(result)).byteLength + inactiveBytes > DRAFT_MAX_CANONICAL_BYTES) return invalidDraft();
  return result;
}
