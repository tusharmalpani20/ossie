import type { ContentReceipt } from "./content-types";
import { ApiError } from "./api";
import { validateDemoPreviewDraft } from "./demo-publication-response";

export type DemoPreviewSnapshotState =
  | { status: "idle" | "loading" }
  | { status: "ready"; receipt: ContentReceipt }
  | { status: "error" | "stale" | "blocked"; message: string };

export type DemoPreviewSnapshotIdentity = {
  contentId: string;
  projectId: string;
  generation: number;
};

export function createDemoPreviewSnapshotController(options: {
  identity: DemoPreviewSnapshotIdentity;
  load: () => Promise<ContentReceipt>;
  canEnter: () => boolean;
  onState: (state: DemoPreviewSnapshotState) => void;
  onDenied: () => void;
}) {
  const identity = { ...options.identity };
  let epoch = 0;
  const blocked = () => options.onState({
    status: "blocked",
    message: "Confirm your saved changes and reconnect before opening Preview.",
  });
  return {
    async load(): Promise<void> {
      const request = ++epoch;
      if (!options.canEnter()) { blocked(); return; }
      options.onState({ status: "loading" });
      try {
        const receipt = await options.load();
        if (request !== epoch) return;
        if (!options.canEnter()) { blocked(); return; }
        const { content, draft } = receipt;
        // A generation change is actionable only after the complete identity matches.
        if (content.id !== identity.contentId || content.projectId !== identity.projectId ||
          content.kind !== "demo" || draft.kind !== "demo") {
          options.onState({ status: "error", message: "The saved Demo identity could not be confirmed. Return to the editor and try again." });
          return;
        }
        validateDemoPreviewDraft(draft);
        const positive = (value: number) => Number.isSafeInteger(value) && value > 0;
        if (!positive(content.generation) || !positive(content.revision) ||
          content.chapterCount !== undefined && content.chapterCount !== draft.chapters.length ||
          content.screenCount !== undefined && content.screenCount !== draft.chapters.reduce((count, chapter) => count + chapter.screens.length, 0)) {
          throw Error("The saved Demo counts or revision could not be confirmed.");
        }
        if (content.generation !== identity.generation) {
          options.onState({ status: "stale", message: "This Draft was replaced. Return and reopen the editor before previewing it." });
          return;
        }
        // Own the fetched value: later changes to a caller's object cannot alter this journey.
        options.onState({ status: "ready", receipt: structuredClone(receipt) });
      } catch (error) {
        if (request !== epoch) return;
        if (error instanceof ApiError && [401, 403, 404, 410].includes(error.status)) {
          options.onState({ status: "idle" });
          options.onDenied();
          return;
        }
        options.onState({ status: "error", message: "We couldn't confirm the saved Demo. Check your connection and retry loading Preview." });
      }
    },
    // Cancellation is logical: injected reads may finish, but can never publish private data.
    cancel(): void { epoch++; options.onState({ status: "idle" }); },
  };
}
