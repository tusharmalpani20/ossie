import { DraftDemoScreenCropController } from "./draft-demo-screen-crop-controller";
import { DraftDemoTextNoteController } from "./draft-demo-text-note-controller";
import { DraftDemoHighlightController } from "./draft-demo-highlight-controller";
import { DraftDemoCtaController } from "./draft-demo-cta-controller";
import { DraftDemoScreenReplacementController } from "./draft-demo-screen-replacement-controller";
import { DraftDemoGuideController } from "./draft-demo-guide-controller";
import { DraftDemoScreenController } from "./draft-demo-screen-controller";
import { DraftDemoChapterController } from "./draft-demo-chapter-controller";
import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import { api } from "./api";
import { DraftModernSectionController } from "./draft-modern-section-controller";
import { DraftTextController } from "./draft-text-controller";
import { DraftStepController } from "./draft-step-controller";
import { DraftHeaderController } from "./draft-header-controller";
import { DraftDividerController } from "./draft-divider-controller";
import { DraftGifController } from "./draft-gif-controller";
import { DraftCalloutController } from "./draft-callout-controller";

/** Builds the fixed insertion controllers bound to this live Draft room. */
export function createDraftInsertionControllers(contentId: string, generation: number, doc: Y.Doc, provider: HocuspocusProvider, publish: () => void, authority: () => Promise<void>, allowed: () => boolean, flush: () => Promise<void>, denied: () => void, current: () => boolean, olderGeneration: () => void) {
  return {
    demoTextNotes: new DraftDemoTextNoteController(contentId, generation, doc, provider, publish, authority, allowed, flush, api, denied, current, olderGeneration),
    demoHighlights: new DraftDemoHighlightController(contentId, generation, doc, provider, publish, authority, allowed, flush, api, denied, current, olderGeneration),
    demoCtas: new DraftDemoCtaController(contentId, generation, doc, provider, publish, authority, allowed, flush, api, denied, current, olderGeneration),
    demoGuides: new DraftDemoGuideController(contentId, generation, doc, provider, publish, authority, allowed, flush, api, denied, current, olderGeneration),
    demoChapters: new DraftDemoChapterController(contentId, generation, doc, provider, publish, authority, allowed, flush, api, denied, current, olderGeneration),
    demoScreenReplacements: new DraftDemoScreenReplacementController(contentId, generation, doc, provider, publish, authority, allowed, flush, api, denied, current, olderGeneration),
    demoScreenCrops: new DraftDemoScreenCropController(contentId, generation, doc, provider, publish, authority, allowed, flush, api, denied, current, olderGeneration),
    demoScreens: new DraftDemoScreenController(contentId, generation, doc, provider, publish, authority, allowed, flush, api, denied, current, olderGeneration),
    sectionCreations: new DraftModernSectionController(contentId, generation, doc, provider, publish, authority, allowed, flush, api, denied, current, olderGeneration),
    texts: new DraftTextController(contentId, generation, doc, provider, publish, authority, allowed, api, denied, current, olderGeneration, flush),
    steps: new DraftStepController(contentId, generation, doc, provider, publish, authority, allowed, flush, api, denied, current, olderGeneration),
    headers: new DraftHeaderController(contentId, generation, doc, provider, publish, authority, allowed, flush, api, denied, current, olderGeneration),
    dividers: new DraftDividerController(contentId, generation, doc, provider, publish, authority, allowed, flush, api, denied, current, olderGeneration),
    gifs: new DraftGifController(contentId, generation, doc, provider, publish, authority, allowed, flush, api, denied, current, olderGeneration),
    callouts: new DraftCalloutController(contentId, generation, doc, provider, publish, authority, allowed, flush, api, denied, current, olderGeneration),
  };
}
