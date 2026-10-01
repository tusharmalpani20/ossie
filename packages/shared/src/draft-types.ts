export type DraftKind = "document" | "demo";
export type DraftBody = { type: "doc"; content: [{ type: "paragraph"; content: [] }] };
export type DocumentStep = {
  id: string; type: "step"; title: string; body: DraftBody;
  sourceUrl: string | null; assetId: string; altText: string; annotations: [];
};
export type DocumentSection = { id: string; title: string; blocks: DocumentStep[] };
export type DocumentDraft = {
  schemaVersion: 1; kind: "document"; title: string; summary: string;
  locale: "en"; cover: null; icon: null; tags: []; sections: DocumentSection[];
};
export type DemoGuide = {
  id: string; type: "guide"; title: string; body: ""; accessibleText: string;
  point: { x: number; y: number }; trigger: "click"; enabled: true;
  destination: { type: "next" | "finish" };
};
export type DemoScreen = {
  id: string; title: string; assetId: string; altText: string; width: number; height: number;
  fit: "contain"; overlays: DemoGuide[];
};
export type DemoChapter = { id: string; title: string; screens: DemoScreen[] };
export type DemoDraft = {
  schemaVersion: 1; kind: "demo"; title: string; summary: string; cover: null;
  chapters: DemoChapter[];
};
export type Draft = DocumentDraft | DemoDraft;
export type CaptureDraftInput = {
  assetId: string; width: number; height: number; instruction: string;
  altText: string; sourceUrl: string | null; click: { x: number; y: number };
};
export type DraftBootstrap = { state: Uint8Array; canonical: Draft };
