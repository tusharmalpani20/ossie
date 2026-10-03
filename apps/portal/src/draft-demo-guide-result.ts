import * as Y from "yjs";
import {
  canonicalInitialDemoGuide,
  decodeDraft,
  demoGuideRecords,
  demoGuidePlacement,
  validateDemoGuidePlacement,
  type DemoGuideOperation,
  type DemoGuideProposal,
  type DemoGuideStatus,
} from "@ossie/shared";
export async function demoGuideDigest(value: string) {
  return hexDigest(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
  );
}
function hexDigest(bytes: ArrayBuffer) {
  return [...new Uint8Array(bytes)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}
export function sameDemoGuidePlacement(a: unknown, b: unknown) {
  return (
    JSON.stringify(validateDemoGuidePlacement(a)) ===
    JSON.stringify(validateDemoGuidePlacement(b))
  );
}
/** Validate immutable receipt and exact retained payload before any live-room merge. */
export async function validateDemoGuideResult(
  value: DemoGuideStatus,
  attempt: {
    id: string;
    proposal: DemoGuideProposal;
    expectedDigest: string | null;
  },
  generation: number,
): Promise<{ operation: DemoGuideOperation; bytes: Uint8Array }> {
  const operation = structuredClone(value.operation);
  const keys = [
    "operationId",
    "action",
    "guideId",
    "placement",
    "guideDigest",
    "sourceOperationId",
    "generation",
    "revision",
  ];
  if (
    !operation ||
    Object.keys(operation).length !== 8 ||
    keys.some((key) => !Object.hasOwn(operation, key))
  )
    throw Error("The Guide receipt shape could not be confirmed.");
  const proposal = attempt.proposal;
  if (
    operation.operationId !== attempt.id ||
    operation.action !== proposal.action ||
    operation.generation !== generation ||
    operation.sourceOperationId !== proposal.sourceOperationId ||
    (proposal.guideId !== null && operation.guideId !== proposal.guideId) ||
    !/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(operation.guideId) ||
    !sameDemoGuidePlacement(operation.placement, proposal.placement) ||
    !Number.isSafeInteger(operation.revision) ||
    operation.revision < 1 ||
    (proposal.expectedRevision !== null &&
      operation.revision !== proposal.expectedRevision + 1) ||
    !/^[0-9a-f]{64}$/.test(operation.guideDigest)
  )
    throw Error("The Guide receipt could not be confirmed.");
  const expected =
    attempt.expectedDigest ??
    (await demoGuideDigest(
      canonicalInitialDemoGuide(operation.guideId, proposal.guide!),
    ));
  if (
    operation.guideDigest !== expected ||
    (value.content.generation === generation &&
      value.content.revision < operation.revision)
  )
    throw Error("The immutable source Guide could not be confirmed.");
  const bytes = Uint8Array.from(atob(value.stateBase64), (char) =>
    char.charCodeAt(0),
  );
  if (
    value.content.generation === generation &&
    value.content.revision === operation.revision
  ) {
    const scratch = new Y.Doc();
    try {
      Y.applyUpdate(scratch, bytes);
      const record = demoGuideRecords(scratch).find(
        (record) => record.id === operation.guideId,
      );
      if (
        !record ||
        !record.managed ||
        record.screenId !== proposal.placement.screenId ||
        record.deleted !==
          (proposal.action === "remove" || proposal.action === "delete")
      )
        throw Error("The saved Guide lifecycle could not be confirmed.");
      const actual = decodeDraft(bytes);
      if (actual.kind !== "demo")
        throw Error("The saved Demo could not be confirmed.");
      if (
        !record.deleted &&
        !sameDemoGuidePlacement(
          demoGuidePlacement(actual, operation.guideId),
          operation.placement,
        )
      )
        throw Error("The saved Guide position could not be confirmed.");
      if ((await demoGuideDigest(JSON.stringify(record.guide))) !== expected)
        throw Error("The saved full Guide could not be confirmed.");
    } finally {
      scratch.destroy();
    }
  }
  return { operation, bytes };
}
