import * as Y from "yjs";
import { validateDemoPublicationDraft } from "./demo-publication-response";
import {
  canonicalInitialDemoHighlight,
  DRAFT_MAX_STATE_BYTES,
  decodeDraft,
  demoHighlightRecords,
  validateDemoHighlightPlacement,
  validateDemoHighlightOperation,
  type DemoDraft,
  type DemoHighlightPlacement,
  type DemoHighlightOperation,
  type DemoHighlightProposal,
  type DemoHighlightStatus,
} from "@ossie/shared";
export async function demoHighlightDigest(value: string) {
  return hexDigest(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
  );
}
function hexDigest(bytes: ArrayBuffer) {
  return [...new Uint8Array(bytes)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}
export function sameDemoHighlightPlacement(a: unknown, b: unknown) {
  return (
    JSON.stringify(validateDemoHighlightPlacement(a)) ===
    JSON.stringify(validateDemoHighlightPlacement(b))
  );
}
/** Validate immutable receipt and exact retained payload before any live-room merge. */
export async function validateDemoHighlightResult(
  value: DemoHighlightStatus,
  attempt: {
    id: string;
    proposal: DemoHighlightProposal;
    expectedDigest: string | null;
  },
  generation: number,
): Promise<{ operation: DemoHighlightOperation; bytes: Uint8Array }> {
  value = structuredClone(value);
  const operation = validateDemoHighlightOperation(value.operation);
  const {bytes, draft: actual} = validateDemoHighlightState(value);
  const proposal = structuredClone(attempt.proposal);
  if (
    operation.operationId !== attempt.id ||
    operation.action !== proposal.action ||
    operation.generation !== generation ||
    operation.sourceOperationId !== proposal.sourceOperationId ||
    (proposal.highlightId !== null && operation.highlightId !== proposal.highlightId) ||
    !/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(operation.highlightId) ||
    !sameDemoHighlightPlacement(operation.placement, proposal.placement) ||
    !Number.isSafeInteger(operation.revision) ||
    operation.revision < 1 ||
    (proposal.expectedRevision !== null &&
      operation.revision !== proposal.expectedRevision + 1) ||
    !/^[0-9a-f]{64}$/.test(operation.highlightDigest)
  )
    throw Error("The Highlight receipt could not be confirmed.");
  const expected =
    attempt.expectedDigest ??
    (await demoHighlightDigest(
      canonicalInitialDemoHighlight(operation.highlightId, proposal.highlight!),
    ));
  if (
    operation.highlightDigest !== expected ||
    (value.content.generation === generation &&
      value.content.revision < operation.revision)
  )
    throw Error("The immutable source Highlight could not be confirmed.");
  if (
    value.content.generation === generation
  ) {
    const scratch = new Y.Doc();
    try {
      Y.applyUpdate(scratch, bytes);
      const record = demoHighlightRecords(scratch).find(
        (record) => record.id === operation.highlightId,
      );
      if (
        !record ||
        record.screenId !== proposal.placement.screenId
      ) throw Error("The retained Highlight owner could not be confirmed.");
      if (value.content.revision !== operation.revision) return { operation, bytes };
      if (record.deleted !==
          (proposal.action === "remove" || proposal.action === "delete")
      )
        throw Error("The saved Highlight lifecycle could not be confirmed.");
      if (!actual || actual.kind !== "demo")
        throw Error("The saved Demo could not be confirmed.");
      if (
        !record.deleted &&
        !sameDemoHighlightPlacement(
          demoHighlightPlacement(actual, operation.highlightId),
          operation.placement,
        )
      )
        throw Error("The saved Highlight position could not be confirmed.");
      if ((await demoHighlightDigest(JSON.stringify(record.highlight))) !== expected)
        throw Error("The saved full Highlight could not be confirmed.");
    } finally {
      scratch.destroy();
    }
  }
  return { operation, bytes };
}

/** Neutral Overlay adjacency includes Guide, CTA and Highlight neighbors. */
export function demoHighlightPlacement(draft: DemoDraft, id: string): DemoHighlightPlacement {
  for (const chapter of draft.chapters) for (const screen of chapter.screens) {
    const index = screen.overlays.findIndex(overlay => overlay.id === id && overlay.type === "highlight");
    if (index >= 0) return {screenId: screen.id, previousOverlayId: screen.overlays[index - 1]?.id ?? null, nextOverlayId: screen.overlays[index + 1]?.id ?? null};
  }
  throw Error("The Highlight is unavailable. Review the current Draft.");
}

/** Current response projection and native state are one strict snapshot, even
 * when its immutable receipt belongs to a historical generation. */
export function validateDemoHighlightState(value: Pick<DemoHighlightStatus, "content" | "draft" | "stateBase64">) {
  const draft = validateDemoHighlightReview(value);
  if (typeof value.stateBase64 !== "string" || value.stateBase64.length > 4 * Math.ceil(DRAFT_MAX_STATE_BYTES / 3)) throw Error("The current Highlight state could not be confirmed.");
  const binary = atob(value.stateBase64);
  if (btoa(binary) !== value.stateBase64) throw Error("The current Highlight state could not be confirmed.");
  const bytes = Uint8Array.from(binary, char => char.charCodeAt(0)), actual = decodeDraft(bytes);
  if (actual.kind !== "demo" || JSON.stringify(actual) !== JSON.stringify(draft))
    throw Error("The current Highlight projection could not be confirmed.");
  return {bytes, draft: actual};
}

/** Fresh Content reads expose canonical JSON, not invented native state bytes. */
export function validateDemoHighlightReview(value: {content: {id: string; projectId: string; kind: string; title: string; revision: number; generation: number}; draft: unknown}): DemoDraft {
  const content = value.content, id = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;
  if (!content || !id.test(content.id) || !id.test(content.projectId) || content.kind !== "demo" ||
      !Number.isSafeInteger(content.revision) || content.revision < 1 || content.revision > 2147483647 ||
      !Number.isSafeInteger(content.generation) || content.generation < 1 || content.generation > 999999999) throw Error("The current Highlight Draft could not be confirmed.");
  validateDemoPublicationDraft(value.draft);
  if (content.title !== value.draft.title) throw Error("The current Highlight title could not be confirmed.");
  return value.draft;
}

/** Validate the combined native room before applying an immutable saved receipt.
 * Later local/peer content remains intact; wrong retained ownership never merges. */
export function validateDemoHighlightMerge(doc: Y.Doc, bytes: Uint8Array, id: string, screenId: string) {
  const scratch = new Y.Doc();
  try {
    Y.applyUpdate(scratch, Y.encodeStateAsUpdate(doc));
    Y.applyUpdate(scratch, bytes);
    const record = demoHighlightRecords(scratch).find(record => record.id === id);
    if (!record || record.screenId !== screenId) throw Error("The current retained Highlight owner could not be confirmed.");
  } finally { scratch.destroy(); }
}
