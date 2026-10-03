import { expect, test } from "bun:test";
import { ApiError } from "./api";
import type { DemoHistoryPreview } from "@ossie/shared";
import { createDemoHistoryPreviewController, type DemoHistoryPreviewState } from "./demo-history-preview-snapshot";

const identity = { contentId: "demo", projectId: "project", eventId: "event" };
function snapshot(): DemoHistoryPreview {
  return {
    content: { id: "demo", projectId: "project", kind: "demo", title: "Current renamed Demo", generation: 5, revision: 7 },
    event: { id: "event", auditEventId: "audit", actor: { id: "member", name: "Second editor" }, createdAt: "2026-10-04T00:00:00.000Z", operation: "content.draft.edited", type: "editing", label: "Demo edited", summary: "Summary edited.", contentTitle: "Retained Demo", generation: 1, revision: 2 },
    draft: { schemaVersion: 1, kind: "demo", title: "Retained Demo", summary: "Recorded summary", cover: null, chapters: [{ id: "chapter", title: "Introduction", screens: [] }] },
  };
}
function pending() {
  let resolve!: (value: DemoHistoryPreview) => void, reject!: (reason: unknown) => void;
  const promise = new Promise<DemoHistoryPreview>((yes, no) => { resolve = yes; reject = no; });
  return { resolve, reject, promise };
}
function setup(load: () => Promise<DemoHistoryPreview>, onFailure: (error: unknown) => Promise<boolean> = async () => false) {
  const states: DemoHistoryPreviewState[] = [];
  const controller = createDemoHistoryPreviewController({ identity, load, onFailure, onState: state => states.push(state) });
  return { controller, states, latest: () => states.at(-1) };
}

test("historical playback accepts a retained generation independent of newer current Draft and owns the snapshot", async () => {
  const value = snapshot(), view = setup(async () => value);
  await view.controller.load();
  expect(view.latest()).toMatchObject({ status: "ready", snapshot: { content: { generation: 5, title: "Current renamed Demo" }, event: { generation: 1, revision: 2 }, draft: { title: "Retained Demo" } } });
  value.draft.summary = "Later caller mutation";
  value.event.actor.name = "Changed actor";
  expect(view.latest()).toMatchObject({ status: "ready", snapshot: { draft: { summary: "Recorded summary" }, event: { actor: { name: "Second editor" } } } });
});

test("only the exact selected content, Project, event and supported Demo can become historical playback", async () => {
  const patches = [
    (v: DemoHistoryPreview) => { v.content.id = "other"; },
    (v: DemoHistoryPreview) => { v.content.projectId = "other"; },
    (v: DemoHistoryPreview) => { v.event.id = "other"; },
    (v: DemoHistoryPreview) => { (v.content as {kind:string}).kind = "document"; },
    (v: DemoHistoryPreview) => { (v.draft as {kind:string}).kind = "document"; },
    (v: DemoHistoryPreview) => { (v.draft as {schemaVersion:number}).schemaVersion = 2; },
    (v: DemoHistoryPreview) => { v.event.contentTitle = "Different retained title"; },
    (v: DemoHistoryPreview) => { v.event.generation = 0; },
    (v: DemoHistoryPreview) => { v.event.revision = 1.5; },
    (v: DemoHistoryPreview) => { v.event.createdAt = "bad timestamp"; },
  ];
  for (const patch of patches) {
    const value = snapshot(); patch(value);
    const view = setup(async () => value); await view.controller.load();
    expect(view.latest()?.status).toBe("error");
    expect(view.states.some(state => state.status === "ready")).toBe(false);
  }
});

test("new reads and exit fence late successful reads and late denials", async () => {
  const first = pending(), second = pending(); let calls = 0, failures = 0;
  const view = setup(() => ++calls === 1 ? first.promise : second.promise, async () => { failures++; return true; });
  const old = view.controller.load(), fresh = view.controller.load();
  const value = snapshot(); value.draft.summary = "Fresh authorized response";
  second.resolve(value); await fresh;
  first.reject(new ApiError("Old denial", 403)); await old;
  expect(failures).toBe(0);
  expect(view.latest()).toMatchObject({ status: "ready", snapshot: { draft: { summary: "Fresh authorized response" } } });
  const late = pending(), exited = setup(() => late.promise);
  const read = exited.controller.load(); exited.controller.cancel(); late.resolve(snapshot()); await read;
  expect(exited.states.map(state => state.status)).toEqual(["loading", "idle"]);
});

test("real denied scope clears the old snapshot while missing history or transport can be retried", async () => {
  let fails = false;
  const denied = setup(async () => { if (fails) throw new ApiError("Access removed", 403); return snapshot(); }, async error => error instanceof ApiError && error.status === 403);
  await denied.controller.load(); fails = true; await denied.controller.load();
  expect(denied.latest()).toEqual({ status: "idle" });
  for (const error of [new ApiError("Saved point unavailable", 404), new ApiError("Connection unavailable", 0)]) {
    let calls = 0;
    const view = setup(async () => { if (++calls === 1) throw error; return snapshot(); });
    await view.controller.load(); expect(view.latest()?.status).toBe("error");
    await view.controller.load(); expect(view.latest()?.status).toBe("ready");
  }
});

test("an asynchronous authority result cannot overwrite a newer read or restore private state after exit", async () => {
  let finish!: (allowed: boolean) => void;
  const authority = new Promise<boolean>(resolve => { finish = resolve; });
  let calls = 0;
  const view = setup(async () => { if (++calls === 1) throw new ApiError("Scope unavailable", 404); return snapshot(); }, () => authority);
  const old = view.controller.load(); await Promise.resolve();
  await view.controller.load(); finish(false); await old;
  expect(view.latest()?.status).toBe("ready");
  let rejectAuthority!: (reason: unknown) => void;
  const failedAuthority = new Promise<boolean>((_, no) => { rejectAuthority = no; });
  const exited = setup(async () => { throw new ApiError("Scope unavailable", 404); }, () => failedAuthority);
  const read = exited.controller.load(); await Promise.resolve(); exited.controller.cancel();
  rejectAuthority(new Error("Offline authority check")); await read;
  expect(exited.latest()).toEqual({ status: "idle" });
});
