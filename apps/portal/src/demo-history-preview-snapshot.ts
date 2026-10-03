import type { DemoHistoryPreview } from "@ossie/shared";

export type DemoHistoryPreviewState =
  | { status: "idle" | "loading" }
  | { status: "ready"; snapshot: DemoHistoryPreview }
  | { status: "error"; message: string };

type Identity = { contentId: string; projectId: string; eventId: string };
const positive = (value: unknown) => Number.isSafeInteger(value) && Number(value) > 0;
function matches(value: DemoHistoryPreview, identity: Identity): boolean {
  const { content, event, draft } = value;
  return content?.id === identity.contentId && content.projectId === identity.projectId &&
    content.kind === "demo" && positive(content.generation) && positive(content.revision) &&
    event?.id === identity.eventId && positive(event.generation) && positive(event.revision) &&
    typeof event.createdAt === "string" && Number.isFinite(Date.parse(event.createdAt)) &&
    typeof event.actor?.id === "string" && typeof event.actor.name === "string" &&
    draft?.kind === "demo" && draft.schemaVersion === 1 &&
    typeof draft.title === "string" && typeof draft.summary === "string" &&
    Array.isArray(draft.chapters) && event.contentTitle === draft.title;
}

/** Historical identity is the saved event, never the current editor generation. */
export function createDemoHistoryPreviewController(options: {
  identity: Identity;
  load: () => Promise<DemoHistoryPreview>;
  onFailure: (failure: unknown) => Promise<boolean>;
  onState: (state: DemoHistoryPreviewState) => void;
}) {
  const identity = { ...options.identity };
  let epoch = 0;
  return {
    async load(): Promise<void> {
      const request = ++epoch;
      // Clear the previous private snapshot before starting another authority read.
      options.onState({ status: "loading" });
      try {
        const snapshot = await options.load();
        if (request !== epoch) return;
        if (!matches(snapshot, identity)) throw new Error("The selected historical Demo could not be confirmed.");
        options.onState({ status: "ready", snapshot: structuredClone(snapshot) });
      } catch (failure) {
        if (request !== epoch) return;
        try {
          const cleared = await options.onFailure(failure);
          if (request !== epoch) return;
          if (cleared) { options.onState({ status: "idle" }); return; }
        } catch {
          if (request !== epoch) return;
        }
        options.onState({ status: "error", message: "We couldn't confirm this saved Demo. Check your connection and retry the historical preview." });
      }
    },
    cancel(): void { epoch++; options.onState({ status: "idle" }); },
  };
}
