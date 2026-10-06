import type * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import { api } from "./api";
import { DraftDemoGuideDestinationController } from "./draft-demo-guide-destination-controller";
import { DraftDemoCtaSaveController } from "./draft-demo-cta-save-controller";
/** Semantic Overlay settings controllers share the current room's admission and recovery boundary. */
export function createDraftDemoSettingsControllers(contentId: string, generation: number, doc: Y.Doc, provider: HocuspocusProvider, publish: () => void, authority: () => Promise<void>, allowed: () => boolean, flush: () => Promise<void>, denied: () => void, current: () => boolean, olderGeneration: () => void) {
    return {
        demoGuideDestinations: new DraftDemoGuideDestinationController(contentId, generation, doc, provider, publish, authority, allowed, flush, api, denied, current, olderGeneration),
        demoCtaSaves: new DraftDemoCtaSaveController(contentId, generation, doc, provider, publish, authority, allowed, flush, api, denied, current, olderGeneration),
    };
}
