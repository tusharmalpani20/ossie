export type DraftKind = "document" | "demo";
export type DraftBodyMark =
  | { type: "bold" | "italic" }
  | { type: "link"; attrs: { href: string; target: "_blank"; rel: "noopener noreferrer nofollow"; class: null; title: null } };
export type DraftInline = { type: "text"; text: string; marks?: DraftBodyMark[] } | { type: "hardBreak" };
export type DraftParagraph = { type: "paragraph"; content: DraftInline[] };
export type DraftListItem = { type: "listItem"; content: [DraftParagraph, ...DraftBodyBlock[]] };
export type DraftBodyBlock =
  | { type: "markdown"; text: string }
  | DraftParagraph
  | { type: "heading"; attrs: { level: 2 | 3 }; content: DraftInline[] }
  | { type: "bulletList"; content: DraftListItem[] }
  | { type: "orderedList"; attrs: { start: number }; content: DraftListItem[] };
export type DraftBody = { type: "doc"; content: DraftBodyBlock[] };
export type DocumentAnnotationColor = "primary" | "highlight";
export type DocumentAnnotationPlacement = "top" | "right" | "bottom" | "left";
export type DocumentAnnotationAppearance = { color?: DocumentAnnotationColor; placement?: DocumentAnnotationPlacement };
type DocumentAnnotationRectangle = { id: string; x: number; y: number; width: number; height: number; label: string };
export type DocumentHighlight = DocumentAnnotationRectangle & DocumentAnnotationAppearance & { type: "highlight" };
export type DocumentBox = Omit<DocumentHighlight, "type"> & { type: "box" };
export type DocumentBlur = DocumentAnnotationRectangle & { type: "blur" };
export type DocumentArrow = DocumentAnnotationAppearance & { id: string; type: "arrow"; x: number; y: number; endX: number; endY: number; label: string };
export type DocumentAnnotation = DocumentHighlight | DocumentBox | DocumentArrow | DocumentBlur;
export type DocumentCrop = { x: number; y: number; width: number; height: number };
export type DocumentStep = {
  id: string; type: "step"; title: string; body: DraftBody;
  sourceUrl: string | null; assetId: string | null; altText: string; annotations: DocumentAnnotation[]; decorative?: true; crop?: DocumentCrop;
};
export type DocumentText = { id: string; type: "text"; body: DraftBody };
export type DocumentCallout = { id: string; type: "tip" | "alert"; body: DraftBody };
export type DocumentHeader = { id: string; type: "header"; title: string };
export type DocumentGif = { id: string; type: "gif"; assetId: string; altText: string; decorative?: true };
export type DocumentGifInput = Omit<DocumentGif, "id" | "type">;
export type DocumentDivider = { id: string; type: "divider" };
export type DocumentBlock = DocumentStep | DocumentText | DocumentCallout | DocumentHeader | DocumentDivider | DocumentGif;
export type DocumentSection = { id: string; title: string; blocks: DocumentBlock[] };
export type DraftCover = { assetId: string; altText: string; decorative?: true };
export type DocumentDraft = {
  schemaVersion: 1; kind: "document"; title: string; summary: string;
  locale: string; cover: DraftCover | null; icon: string | null; tags: string[]; sections: DocumentSection[];
};
export type DocumentMetadata = Pick<DocumentDraft, "locale" | "tags">;
export type DemoGuideDestination = {type:'none'} | {type:'next'} | {type:'finish'} | {type:'screen';screenId:string} | {type:'chapter';chapterId:string} | {type:'url';url:string};
export type DemoGuideInput = { title: string; accessibleText: string; point: {x:number;y:number}; destination: DemoGuideDestination };
export type DemoGuideAppearance = { placement: 'auto' | 'top' | 'right' | 'bottom' | 'left'; pointerVisible: boolean };
export type DemoGuide = {
  id: string; type: "guide"; title: string; body: string; accessibleText: string;
  point: { x: number; y: number }; trigger: "click"; enabled: true;
  destination: DemoGuideDestination;
  appearance?: DemoGuideAppearance;
};
export type DemoCtaRect = { x: number; y: number; width: number; height: number };
export type DemoCta = {
  id: string; type: "cta"; title: string; accessibleText: string; rect: DemoCtaRect;
  trigger: "click"; enabled: true; destination: DemoGuideDestination; style: "primary" | "neutral";
};
export type DemoCtaInput = Omit<DemoCta, "id" | "type" | "trigger" | "enabled">;
export type DemoHighlightRect = { x: number; y: number; width: number; height: number };
export type DemoHighlight = {
  id: string; type: "highlight"; title: string; tooltip: string; rect: DemoHighlightRect;
  style: "outline" | "scrim"; intensity: "low" | "medium" | "high";
  color: "primary" | "highlight"; enabled: true;
};
export type DemoHighlightInput = Omit<DemoHighlight, "id" | "type" | "enabled">;
export type DemoTextNote = {
  id: string; type: "text"; title: string; body: DraftBody; rect: DemoCtaRect; enabled: true;
};
export type DemoTextNoteInput = Pick<DemoTextNote, "title" | "rect">;
export type DemoOverlay = DemoGuide | DemoCta | DemoHighlight | DemoTextNote;
/** Legacy screenshot bytes omit a discriminator; cards never synthesize media. */
export type DemoScreenshotScreen = {
  id: string; title: string; assetId: string; altText: string; width: number; height: number;
  fit: "contain"; overlays: DemoOverlay[]; crop?: DocumentCrop;
};
export type DemoCardKind = 'welcome' | 'finish';
export type DemoCardScreen = {id:string;title:string;cardKind:DemoCardKind;body:DraftBody;overlays:[DemoCta]};
export type DemoScreen = DemoScreenshotScreen | DemoCardScreen;
export type DemoScreenInput = { assetId: string; title: string; altText: string };
export type DemoChapterInput = { title: string };
export type DemoChapter = { id: string; title: string; screens: DemoScreen[] };
export type DemoDraft = {
  schemaVersion: 1; kind: "demo"; title: string; summary: string; cover: DraftCover | null;
  chapters: DemoChapter[];
};
export type Draft = DocumentDraft | DemoDraft;
export type CaptureDraftInput = {
  assetId: string; width: number; height: number; instruction: string;
  altText: string; sourceUrl: string | null; click: { x: number; y: number };
  /** Document only; supplied marks retain reviewed identity and source geometry. */
  annotations?: DocumentAnnotation[];
};
export type DraftBootstrap = { state: Uint8Array; canonical: Draft };
