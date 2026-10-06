import * as Y from "yjs";
import {
  canonicalInitialDemoCta,
  decodeDraft,
  demoCtaRecords,
  validateDemoCtaPlacement,
  type DemoDraft,
  type DemoCtaPlacement,
  type DemoCtaOperation,
  type DemoCtaProposal,
  type DemoCtaStatus,
} from "@ossie/shared";
export async function demoCtaDigest(value: string) {
  return hexDigest(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
  );
}
function hexDigest(bytes: ArrayBuffer) {
  return [...new Uint8Array(bytes)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}
export function sameDemoCtaPlacement(a: unknown, b: unknown) {
  return (
    JSON.stringify(validateDemoCtaPlacement(a)) ===
    JSON.stringify(validateDemoCtaPlacement(b))
  );
}
/** Validate immutable receipt and exact retained payload before any live-room merge. */
export async function validateDemoCtaResult(
  value: DemoCtaStatus,
  attempt: {
    id: string;
    proposal: DemoCtaProposal;
    expectedDigest: string | null;
  },
  generation: number,
): Promise<{ operation: DemoCtaOperation; bytes: Uint8Array }> {
  const operation = structuredClone(value.operation);
  const keys = [
    "operationId",
    "action",
    "ctaId",
    "placement",
    "ctaDigest",
    "sourceOperationId",
    "generation",
    "revision",
  ];
  if (
    !operation ||
    typeof operation !== "object" || Array.isArray(operation) ||
    Reflect.ownKeys(operation).length !== 8 ||
    keys.some((key) => !Object.hasOwn(operation, key))
  )
    throw Error("The CTA receipt shape could not be confirmed.");
  const proposal = attempt.proposal;
  if (
    operation.operationId !== attempt.id ||
    operation.action !== proposal.action ||
    operation.generation !== generation ||
    operation.sourceOperationId !== proposal.sourceOperationId ||
    (proposal.ctaId !== null && operation.ctaId !== proposal.ctaId) ||
    !/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(operation.ctaId) ||
    !sameDemoCtaPlacement(operation.placement, proposal.placement) ||
    !Number.isSafeInteger(operation.revision) ||
    operation.revision < 1 ||
    (proposal.expectedRevision !== null &&
      operation.revision !== proposal.expectedRevision + 1) ||
    !/^[0-9a-f]{64}$/.test(operation.ctaDigest)
  )
    throw Error("The CTA receipt could not be confirmed.");
  const expected =
    attempt.expectedDigest ??
    (await demoCtaDigest(
      canonicalInitialDemoCta(operation.ctaId, proposal.cta!),
    ));
  if (
    operation.ctaDigest !== expected ||
    (value.content.generation === generation &&
      value.content.revision < operation.revision)
  )
    throw Error("The immutable source CTA could not be confirmed.");
  const bytes = Uint8Array.from(atob(value.stateBase64), (char) =>
    char.charCodeAt(0),
  );
  // Later peer revisions need not equal the initial payload, but their native
  // containers must still be valid before merging them into the live room.
  const actual = value.content.generation === generation ? decodeDraft(bytes) : null;
  if (actual && actual.kind !== "demo") throw Error("The saved Demo could not be confirmed.");
  if (
    value.content.generation === generation
  ) {
    const scratch = new Y.Doc();
    try {
      Y.applyUpdate(scratch, bytes);
      const record = demoCtaRecords(scratch).find(
        (record) => record.id === operation.ctaId,
      );
      if (
        !record ||
        record.screenId !== proposal.placement.screenId
      ) throw Error("The retained CTA owner could not be confirmed.");
      if (value.content.revision !== operation.revision) return { operation, bytes };
      if (record.deleted !==
          (proposal.action === "remove" || proposal.action === "delete")
      )
        throw Error("The saved CTA lifecycle could not be confirmed.");
      if (!actual || actual.kind !== "demo")
        throw Error("The saved Demo could not be confirmed.");
      if (
        !record.deleted &&
        !sameDemoCtaPlacement(
          demoCtaPlacement(actual, operation.ctaId),
          operation.placement,
        )
      )
        throw Error("The saved CTA position could not be confirmed.");
      if ((await demoCtaDigest(JSON.stringify(record.cta))) !== expected)
        throw Error("The saved full CTA could not be confirmed.");
    } finally {
      scratch.destroy();
    }
  }
  return { operation, bytes };
}

/** Neutral Overlay adjacency includes both Guide and CTA neighbors. */
export function demoCtaPlacement(draft: DemoDraft, id: string): DemoCtaPlacement {
  for (const chapter of draft.chapters) for (const screen of chapter.screens) {
    const index = screen.overlays.findIndex(overlay => overlay.id === id && overlay.type === "cta");
    if (index >= 0) return {screenId: screen.id, previousOverlayId: screen.overlays[index - 1]?.id ?? null, nextOverlayId: screen.overlays[index + 1]?.id ?? null};
  }
  throw Error("The CTA is unavailable. Review the current Draft.");
}
