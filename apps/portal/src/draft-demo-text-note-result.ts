import * as Y from "yjs";
import { validateDemoPublicationDraft } from "./demo-publication-response";
import {
  canonicalInitialDemoTextNote,
  DRAFT_MAX_STATE_BYTES,
  decodeDraft,
  demoTextNoteRecords,
  validateDemoTextNotePlacement,
  validateDemoTextNoteOperation,
  type DemoDraft,
  type DemoTextNotePlacement,
  type DemoTextNoteOperation,
  type DemoTextNoteProposal,
  type DemoTextNoteStatus,
} from "@ossie/shared";
export async function demoTextNoteDigest(value: string) {
  return hexDigest(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
  );
}
function hexDigest(bytes: ArrayBuffer) {
  return [...new Uint8Array(bytes)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}
export function sameDemoTextNotePlacement(a: unknown, b: unknown) {
  return (
    JSON.stringify(validateDemoTextNotePlacement(a)) ===
    JSON.stringify(validateDemoTextNotePlacement(b))
  );
}
/** Validate immutable receipt and exact retained payload before any live-room merge. */
export async function validateDemoTextNoteResult(
  value: DemoTextNoteStatus,
  attempt: {
    id: string;
    proposal: DemoTextNoteProposal;
    expectedDigest: string | null;
  },
  generation: number,
): Promise<{ operation: DemoTextNoteOperation; bytes: Uint8Array }> {
  value = structuredClone(value);
  const operation = validateDemoTextNoteOperation(value.operation);
  const {bytes, draft: actual} = validateDemoTextNoteState(value);
  const proposal = structuredClone(attempt.proposal);
  if (
    operation.operationId !== attempt.id ||
    operation.action !== proposal.action ||
    operation.generation !== generation ||
    operation.sourceOperationId !== proposal.sourceOperationId ||
    (proposal.noteId !== null && operation.noteId !== proposal.noteId) ||
    !/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(operation.noteId) ||
    !sameDemoTextNotePlacement(operation.placement, proposal.placement) ||
    !Number.isSafeInteger(operation.revision) ||
    operation.revision < 1 ||
    (proposal.expectedRevision !== null &&
      operation.revision !== proposal.expectedRevision + 1) ||
    !/^[0-9a-f]{64}$/.test(operation.noteDigest)
  )
    throw Error("The Text note receipt could not be confirmed.");
  const expected =
    attempt.expectedDigest ??
    (await demoTextNoteDigest(
      canonicalInitialDemoTextNote(operation.noteId, proposal.note!),
    ));
  if (
    operation.noteDigest !== expected ||
    (value.content.generation === generation &&
      value.content.revision < operation.revision)
  )
    throw Error("The immutable source Text note could not be confirmed.");
  if (
    value.content.generation === generation
  ) {
    const scratch = new Y.Doc();
    try {
      Y.applyUpdate(scratch, bytes);
      const record = demoTextNoteRecords(scratch).find(
        (record) => record.id === operation.noteId,
      );
      if (
        !record ||
        record.screenId !== proposal.placement.screenId
      ) throw Error("The retained Text note owner could not be confirmed.");
      if (value.content.revision !== operation.revision) return { operation, bytes };
      if (record.deleted !==
          (proposal.action === "remove" || proposal.action === "delete")
      )
        throw Error("The saved Text note lifecycle could not be confirmed.");
      if (!actual || actual.kind !== "demo")
        throw Error("The saved Demo could not be confirmed.");
      if (
        !record.deleted &&
        !sameDemoTextNotePlacement(
          demoTextNotePlacement(actual, operation.noteId),
          operation.placement,
        )
      )
        throw Error("The saved Text note position could not be confirmed.");
      if ((await demoTextNoteDigest(JSON.stringify(record.note))) !== expected)
        throw Error("The saved full Text note could not be confirmed.");
    } finally {
      scratch.destroy();
    }
  }
  return { operation, bytes };
}

/** Neutral adjacency includes every Overlay kind. */
export function demoTextNotePlacement(draft: DemoDraft, id: string): DemoTextNotePlacement {
  for (const chapter of draft.chapters) for (const screen of chapter.screens) {
    const index = screen.overlays.findIndex(overlay => overlay.id === id && overlay.type === "text");
    if (index >= 0) return {screenId: screen.id, previousOverlayId: screen.overlays[index - 1]?.id ?? null, nextOverlayId: screen.overlays[index + 1]?.id ?? null};
  }
  throw Error("The Text note is unavailable. Review the current Draft.");
}

/** Current response projection and native state are one strict snapshot, even
 * when its immutable receipt belongs to a historical generation. */
export function validateDemoTextNoteState(value: Pick<DemoTextNoteStatus, "content" | "draft" | "stateBase64">) {
  const draft = validateDemoTextNoteReview(value);
  if (typeof value.stateBase64 !== "string" || value.stateBase64.length > 4 * Math.ceil(DRAFT_MAX_STATE_BYTES / 3)) throw Error("The current Text note state could not be confirmed.");
  const binary = atob(value.stateBase64);
  if (btoa(binary) !== value.stateBase64) throw Error("The current Text note state could not be confirmed.");
  const bytes = Uint8Array.from(binary, char => char.charCodeAt(0)), actual = decodeDraft(bytes);
  if (actual.kind !== "demo" || JSON.stringify(actual) !== JSON.stringify(draft))
    throw Error("The current Text note projection could not be confirmed.");
  return {bytes, draft: actual};
}

/** Fresh Content reads expose canonical JSON, not invented native state bytes. */
export function validateDemoTextNoteReview(value: {content: {id: string; projectId: string; kind: string; title: string; revision: number; generation: number}; draft: unknown}): DemoDraft {
  const content = value.content, id = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;
  if (!content || !id.test(content.id) || !id.test(content.projectId) || content.kind !== "demo" ||
      !Number.isSafeInteger(content.revision) || content.revision < 1 || content.revision > 2147483647 ||
      !Number.isSafeInteger(content.generation) || content.generation < 1 || content.generation > 999999999) throw Error("The current Text note Draft could not be confirmed.");
  validateDemoPublicationDraft(value.draft);
  if (content.title !== value.draft.title) throw Error("The current Text note title could not be confirmed.");
  return value.draft;
}

/** Validate the combined native room before applying an immutable saved receipt.
 * Later local/peer content remains intact; wrong retained ownership never merges. */
export function validateDemoTextNoteMerge(doc: Y.Doc, bytes: Uint8Array, id: string, screenId: string) {
  const scratch = new Y.Doc();
  try {
    Y.applyUpdate(scratch, Y.encodeStateAsUpdate(doc));
    Y.applyUpdate(scratch, bytes);
    const record = demoTextNoteRecords(scratch).find(record => record.id === id);
    if (!record || record.screenId !== screenId) throw Error("The current retained Text note owner could not be confirmed.");
  } finally { scratch.destroy(); }
}
