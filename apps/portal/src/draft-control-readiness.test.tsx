import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import * as Y from "yjs";
import { ActorDraftUndo, buildBlankDraft, createId } from "@ossie/shared";
import { createDraftCoverActions } from "./draft-cover-actions";
import { createDraftIconActions } from "./draft-icon-actions";
import { createDraftMetadataActions } from "./draft-metadata-actions";
import { useDraftCover } from "./useDraftCover";
import { useDraftIcon } from "./useDraftIcon";
import { useDraftMetadata } from "./useDraftMetadata";
import { DraftCoverEditor } from "./DraftCoverEditor";
import { DraftIconEditor } from "./DraftIconEditor";
import { DraftMetadataEditor } from "./DraftMetadataEditor";
import { draftControlReadinessMessage, type DraftControlReadiness } from "./draft-control-readiness";

for (const kind of ["document", "demo"] as const) {
  for (const readiness of [{ checking: true, otherBlocked: false }, { checking: true, otherBlocked: true },
    { checking: false, otherBlocked: true }] satisfies DraftControlReadiness[]) {
    test(`${kind} readiness checking=${readiness.checking}, other=${readiness.otherBlocked} preserves disabled controls`, () => {
      const doc = new Y.Doc(); Y.applyUpdate(doc, buildBlankDraft(kind, "Readiness", "").state);
      const undo = new ActorDraftUndo(doc);
      const room = { content: { id: createId(), generation: 1 }, doc, undo, denied: false, stale: false,
        history: { busy: false }, nativeMetadataReady: () => false,
        provider: { unsyncedChanges: 0, flushPendingUpdates() { throw Error("Unexpected write"); } } };
      const coverActions = createDraftCoverActions(() => room), iconActions = createDraftIconActions(() => room),
        metadataActions = createDraftMetadataActions(() => room);
      function Harness() {
        const cover = useDraftCover(coverActions), icon = useDraftIcon(iconActions), metadata = useDraftMetadata(metadataActions);
        return <><DraftCoverEditor saved={coverActions.getCover()} cover={cover} projectId="project" disabled readiness={readiness} onFailure={async () => false} />
          {kind === "document" && <><DraftIconEditor saved={iconActions.getIcon()} icon={icon} disabled readiness={readiness} />
            <DraftMetadataEditor saved={metadataActions.getMetadata()} metadata={metadata} disabled readiness={readiness} /></>}</>;
      }
      try {
        const before = Y.encodeStateAsUpdate(doc), html = renderToStaticMarkup(<Harness />);
        for (const control of kind === "document" ? ["cover", "icon", "metadata"] as const : ["cover"] as const) {
          expect(html.includes(`Checking whether ${control} changes are available.`)).toBe(readiness.checking);
        }
        expect(html.includes("Wait until the Draft is connected and saved and other actions are complete.")).toBe(!readiness.checking || readiness.otherBlocked);
        expect(html).toContain('data-cover-control="choose"');
        expect(html.match(/<button[^>]*data-cover-control="choose"[^>]*>/)?.[0]).toContain("disabled");
        if (readiness.checking) expect(html).toContain('role="status"');
        expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
      } finally { undo.destroy(); doc.destroy(); }
    });
  }
}

test("an unavailable/failed readiness state is never inferred to be an active check", () => {
  expect(draftControlReadinessMessage("cover")).not.toContain("Checking");
  expect(draftControlReadinessMessage("cover", { checking: false, otherBlocked: false })).not.toContain("Checking");
});
