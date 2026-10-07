import { expect, test } from "bun:test";
import { ApiError } from "./api";
import type { ContentReceipt } from "./content-types";
import { createDemoPreviewSnapshotController, type DemoPreviewSnapshotState } from "./demo-preview-snapshot";
import { buildCaptureDraft, type DemoDraft } from "@ossie/shared";
import { validateDemoPublicationDraft } from "./demo-publication-response";

function receipt(revision = 8): ContentReceipt {
  return {
    content: {
      id: "demo", projectId: "project", organizationId: "organization", kind: "demo",
      generation: 2, revision, title: "Saved Demo", summary: "", status: "draft",
      createdAt: "2026-10-04T00:00:00Z", updatedAt: "2026-10-04T00:00:00Z",
      createdBy: { id: "author", name: "Author" }, updatedBy: { id: "author", name: "Author" },
    },
    draft: { schemaVersion: 1, kind: "demo", title: "Saved Demo", summary: "", cover: null,
      chapters: [{ id: "01J00000000000000000000001", title: "Introduction", screens: [] }] },
  };
}

function deferred() {
  let resolve!: (value: ContentReceipt) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<ContentReceipt>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function setup(load: () => Promise<ContentReceipt>) {
  const states: DemoPreviewSnapshotState[] = [];
  let eligible = true, denials = 0;
  const controller = createDemoPreviewSnapshotController({
    identity: { contentId: "demo", projectId: "project", generation: 2 }, load,
    canEnter: () => eligible, onState: state => states.push(state), onDenied: () => { denials++; },
  });
  return { controller, states, latest: () => states.at(-1),
    dirty: () => { eligible = false; }, denials: () => denials };
}

test("private Preview accepts repairable screenshot labels and broken destinations without relaxing Publication parsing", async () => {
  const value = receipt();
  const draft = buildCaptureDraft('demo', 'Saved Demo', '', [{
    assetId: '01J00000000000000000000002', width: 800, height: 600,
    instruction: 'Continue', altText: 'Workspace', sourceUrl: null, click: { x: 0.5, y: 0.5 },
  }]).canonical as DemoDraft;
  const screen = draft.chapters[0]!.screens[0]!;
  screen.title = ' ';
  screen.overlays[0]!.title = ' ';
  if (screen.overlays[0]!.type !== 'guide') throw Error('Expected captured Guide');
  screen.overlays[0]!.destination = { type: 'screen', screenId: '01J00000000000000000000003' };
  value.draft = draft;
  value.content.chapterCount = 1; value.content.screenCount = 1;
  const view = setup(async () => value);
  await view.controller.load();
  expect(view.latest()).toMatchObject({ status: 'ready', receipt: value });
  expect(() => validateDemoPublicationDraft(draft)).toThrow();
});

test("each explicit Preview load reads a fresh saved snapshot and owns its copied payload", async () => {
  let calls = 0;
  const loaded = receipt(), view = setup(async () => { calls++; return loaded; });
  await view.controller.load();
  expect(calls).toBe(1);
  expect(view.states.map(state => state.status)).toEqual(["loading", "ready"]);
  loaded.draft.title = "Changed outside Preview";
  expect(view.latest()).toMatchObject({ status: "ready", receipt: { draft: { title: "Saved Demo" } } });
  await view.controller.load();
  expect(calls).toBe(2);
  expect(view.latest()).toMatchObject({ status: "ready", receipt: { draft: { title: "Changed outside Preview" } } });
});

test("late reads cannot replace a newer Preview or reintroduce data after cancel", async () => {
  const first = deferred(), second = deferred();
  let count = 0;
  const view = setup(() => ++count === 1 ? first.promise : second.promise);
  const oldRead = view.controller.load(), newRead = view.controller.load();
  second.resolve(receipt(9)); await newRead;
  first.resolve(receipt(8)); await oldRead;
  expect(view.latest()).toMatchObject({ status: "ready", receipt: { content: { revision: 9 } } });
  const pending = deferred(), canceled = setup(() => pending.promise);
  const read = canceled.controller.load();
  canceled.controller.cancel();
  pending.resolve(receipt()); await read;
  expect(canceled.states.map(state => state.status)).toEqual(["loading", "idle"]);
});

test("a superseded denial cannot clear a newly authorized Preview", async () => {
  const previous = deferred();
  let calls = 0;
  const view = setup(() => ++calls === 1 ? previous.promise : Promise.resolve(receipt(9)));
  const oldRead = view.controller.load(); await view.controller.load();
  previous.reject(new ApiError("Superseded request denied", 403)); await oldRead;
  expect(view.latest()).toMatchObject({ status: "ready", receipt: { content: { revision: 9 } } });
  expect(view.denials()).toBe(0);
});

test("Preview eligibility is checked before GET and again after edits made during GET", async () => {
  let calls = 0;
  const blocked = setup(async () => { calls++; return receipt(); });
  blocked.dirty(); await blocked.controller.load();
  expect(calls).toBe(0);
  expect(blocked.latest()?.status).toBe("blocked");
  const pending = deferred(), edited = setup(() => pending.promise);
  const read = edited.controller.load(); edited.dirty(); pending.resolve(receipt()); await read;
  expect(edited.latest()?.status).toBe("blocked");
  expect(edited.states.some(state => state.status === "ready")).toBe(false);
});

test("a different generation requires reopening the editor instead of mounting its snapshot", async () => {
  const next = receipt(); next.content.generation = 3;
  const view = setup(async () => next); await view.controller.load();
  expect(view.latest()?.status).toBe("stale");
  expect(view.denials()).toBe(0);
});

test("wrong content, Project or kind cannot become a Preview even with a changed generation", async () => {
  const wrongContent = receipt(); wrongContent.content.id = "other"; wrongContent.content.generation = 3;
  const wrongProject = receipt(); wrongProject.content.projectId = "other";
  const wrongKind = receipt(); wrongKind.content.kind = "document";
  const wrongDraft = receipt(); wrongDraft.draft = { schemaVersion: 1, kind: "document", title: "Other", summary: "", locale: "en", cover: null, icon: null, tags: [], sections: [] };
  for (const value of [wrongContent, wrongProject, wrongKind, wrongDraft]) {
    const view = setup(async () => value); await view.controller.load();
    expect(view.latest()?.status).toBe("error"); expect(view.denials()).toBe(0);
  }
});

test("only current explicit authority denials clear Preview through the parent boundary", async () => {
  for (const status of [401, 403, 404, 410]) {
    const view = setup(async () => { throw new ApiError("Denied", status); });
    await view.controller.load();
    expect(view.latest()).toEqual({ status: "idle" }); expect(view.denials()).toBe(1);
  }
  for (const failure of [new ApiError("Offline", 0), new ApiError("Unavailable", 503), new Error("Transport"), { status: 403 }]) {
    const view = setup(async () => { throw failure; }); await view.controller.load();
    expect(view.latest()?.status).toBe("error"); expect(view.denials()).toBe(0);
  }
  const pending = deferred(), canceled = setup(() => pending.promise);
  const read = canceled.controller.load(); canceled.controller.cancel();
  pending.reject(new ApiError("Old content denied", 403)); await read;
  expect(canceled.latest()).toEqual({ status: "idle" }); expect(canceled.denials()).toBe(0);
});
