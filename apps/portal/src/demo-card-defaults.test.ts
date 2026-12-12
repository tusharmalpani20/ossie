import { expect, test } from "bun:test";
import {
  buildBlankDraft, createDemoCardScreen, createId, demoNavigation, decodeDraft,
  type DemoCardInput, type DemoDraft,
} from "@ossie/shared";
import * as Y from "yjs";
import { defaultDemoCardPlacement } from "./demo-card-defaults";

test("a Welcome can wait for its next screen in a draft, and Finish completes the route", () => {
  const draft = buildBlankDraft("demo", "Transfer", "");
  const original = draft.canonical as DemoDraft;
  const gap = {chapterId: original.chapters[0]!.id, previousScreenId: null, nextScreenId: null};
  const doc = new Y.Doc();
  const card: DemoCardInput = {
    cardKind: "welcome", title: "Stock check", body: { type: "doc", content: [{type: "markdown", text: ""}] },
    action: {title: "Start", accessibleText: "Start", style: "primary", destination: {type: "next"}},
  };
  try {
    Y.applyUpdate(doc, draft.state);
    const welcome = createId();
    createDemoCardScreen(doc, welcome, createId(), card, defaultDemoCardPlacement(original, "welcome", gap), {});
    const pending = decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft;
    expect(demoNavigation(pending).issues.some(issue => issue.type === "terminal-next")).toBe(true);
    const finish = createId();
    createDemoCardScreen(doc, finish, createId(), {
      ...card, cardKind: "finish", action: {...card.action, destination: {type: "finish"}},
    }, defaultDemoCardPlacement(pending, "finish", gap), {});
    const completed = decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft;
    expect(demoNavigation(completed)).toMatchObject({issues: [], reachableFinish: true});
    expect(demoNavigation(completed).next[0]?.targetScreenId).toBe(finish);
    const split = {...completed, chapters: completed.chapters[0]!.screens.map(screen => ({
      id: createId(), title: screen.title, screens: [screen],
    }))};
    expect(defaultDemoCardPlacement(split, "welcome", gap)).toEqual({
      chapterId: split.chapters[0]!.id, previousScreenId: null, nextScreenId: welcome,
    });
    expect(defaultDemoCardPlacement(split, "finish", gap)).toEqual({
      chapterId: split.chapters[1]!.id, previousScreenId: finish, nextScreenId: null,
    });
  } finally {
    doc.destroy();
  }
});
