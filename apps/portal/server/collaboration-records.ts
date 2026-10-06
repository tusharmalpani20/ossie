import {changedDemoGuideDestinations} from './collaboration-demo-destination-causality';
import {assertRawDemoRecords} from "./collaboration-demo-records";
import { changedManagedSections } from "./collaboration-section-causality";
import { changedManagedTexts } from "./collaboration-text-causality";
import { changedManagedHeaders } from "./collaboration-header-causality";
import { changedManagedSteps } from "./collaboration-step-causality";
import { changedManagedCallouts } from "./collaboration-callout-causality";
import * as Y from "yjs";
import type { DocumentGifRecord, DocumentDividerRecord, DocumentHeaderRecord, DocumentCalloutRecord, DocumentStepRecord, DocumentSectionRecord, DocumentTextRecord } from "@ossie/shared";
import { ApiError } from "./core";
type Records = {
  state: Uint8Array;
  chapters: import("@ossie/shared").DemoChapterRecord[];
  screens: import("@ossie/shared").DemoScreenRecord[];
  sections: DocumentSectionRecord[];
  texts: DocumentTextRecord[];
  steps: DocumentStepRecord[];
  callouts: DocumentCalloutRecord[];
  headers: DocumentHeaderRecord[];
  dividers: DocumentDividerRecord[];
  gifs: DocumentGifRecord[];
};
const invalid = () => new ApiError(422, "This Draft update is invalid or changes unsupported structure.");
/** Raw updates retain authoring records; trusted lifecycle commands use their own guards. */
export function assertRawDraftRecords(previous: Records, current: Records) {
  assertRawDemoRecords(previous,current);
  if(changedDemoGuideDestinations(previous,current).length)throw invalid();
  const oldSections = new Map(previous.sections.map(record => [record.id, record]));
  const newSections = new Map(current.sections.map(record => [record.id, record]));
  if (oldSections.size !== newSections.size)
    throw invalid();
  for (const [id, before] of oldSections) {
    const after = newSections.get(id);
    if (!after || before.managed !== after.managed || before.deleted !== after.deleted || before.deleted && JSON.stringify(before.section) !== JSON.stringify(after.section))
      throw invalid();
  }
  const hiddenSections=new Set(previous.sections.filter(record=>record.deleted).map(record=>record.id));
  if(hiddenSections.size&&changedManagedSections(previous,current).some(id=>hiddenSections.has(id)))throw invalid();
  const oldGifs = new Map(previous.gifs.map(record => [record.id, record]));
  const newGifs = new Map(current.gifs.map(record => [record.id, record]));
  if (oldGifs.size !== newGifs.size) throw invalid();
  for (const [id, before] of oldGifs) {
    const after = newGifs.get(id);
    if (!after || before.managed !== after.managed || before.deleted !== after.deleted || JSON.stringify(before.gif) !== JSON.stringify(after.gif)) throw invalid();
  }
  const oldDividers = new Map(previous.dividers.map(record => [record.id, record]));
  const newDividers = new Map(current.dividers.map(record => [record.id, record]));
  if (oldDividers.size !== newDividers.size) throw invalid();
  for (const [id, before] of oldDividers) {
    const after = newDividers.get(id);
    if (!after || before.managed !== after.managed || before.deleted !== after.deleted) throw invalid();
  }
  const oldHeaders = new Map(previous.headers.map(record => [record.id, record]));
  const newHeaders = new Map(current.headers.map(record => [record.id, record]));
  if (oldHeaders.size !== newHeaders.size) throw invalid();
  for (const [id, before] of oldHeaders) {
    const after = newHeaders.get(id);
    if (!after || before.managed !== after.managed || before.deleted !== after.deleted || before.deleted && before.header.title !== after.header.title) throw invalid();
  }
  const hiddenHeaders = new Set(previous.headers.filter(record => record.deleted).map(record => record.id));
  if (hiddenHeaders.size && changedManagedHeaders(previous, current).some(id => hiddenHeaders.has(id))) throw invalid();
  const oldCallouts = new Map(previous.callouts.map(record => [record.id, record]));
  const newCallouts = new Map(current.callouts.map(record => [record.id, record]));
  if (oldCallouts.size !== newCallouts.size) throw invalid();
  for (const [id, before] of oldCallouts) {
    const after = newCallouts.get(id);
    if (!after || before.managed !== after.managed || before.deleted !== after.deleted || before.block.type !== after.block.type || before.deleted && JSON.stringify(before.block) !== JSON.stringify(after.block)) throw invalid();
  }
  const hiddenCallouts = new Set(previous.callouts.filter(record => record.deleted).map(record => record.id));
  if (hiddenCallouts.size && changedManagedCallouts(previous, current).some(id => hiddenCallouts.has(id))) throw invalid();
  const oldSteps = new Map(previous.steps.map(record => [record.id, record]));
  const newSteps = new Map(current.steps.map(record => [record.id, record]));
  if (oldSteps.size !== newSteps.size) throw invalid();
  for (const [id, before] of oldSteps) {
    const after = newSteps.get(id);
    if (!after || before.managed !== after.managed || before.deleted !== after.deleted || before.deleted && JSON.stringify(before.step) !== JSON.stringify(after.step)) throw invalid();
  }
  // Hidden payload includes surviving native ownership, not only its projection.
  const hidden = new Set(previous.steps.filter(record => record.deleted).map(record => record.id));
  if (hidden.size && changedManagedSteps(previous, current).some(id => hidden.has(id))) throw invalid();
  const oldTexts = new Map(previous.texts.map(record => [record.id, record]));
  const newTexts = new Map(current.texts.map(record => [record.id, record]));
  for (const [id, before] of oldTexts) {
    const after = newTexts.get(id);
    if (!after) {
      if (before.managed)
        throw invalid();
      continue;
    }
    if (before.managed !== after.managed || before.deleted !== after.deleted || before.deleted && JSON.stringify(before.body) !== JSON.stringify(after.body))
      throw invalid();
  }
  for (const [id, after] of newTexts)
    if (!oldTexts.has(id) && after.managed)
      throw invalid();
  const hiddenTexts = new Set(previous.texts.filter(record => record.deleted).map(record => record.id));
  if (hiddenTexts.size && changedManagedTexts(previous, current).some(id => hiddenTexts.has(id))) throw invalid();
  assertIntegratedIdentities(previous, current);
}
function record(doc: Y.Doc, collection: string, id: string) {
  const records = doc.getMap("draft").get(collection);
  if (!(records instanceof Y.Map))
    throw invalid();
  const value = records.get(id);
  if (!(value instanceof Y.Map))
    throw invalid();
  return value;
}
function sameIntegratedType(before: unknown, after: unknown) {
  if (!(before instanceof Y.AbstractType) || !(after instanceof Y.AbstractType))
    throw invalid();
  // Separate scratch documents have different JS objects but retain the stable
  // Yjs integrated Item identity. Canonically equal replacement nodes do not.
  const a = before._item?.id, b = after._item?.id;
  if (!a || !b || a.client !== b.client || a.clock !== b.clock)
    throw invalid();
}
function assertIntegratedIdentities(previous: Records, current: Records) {
  // Valid Documents always retain at least one Section; Demo has none.
  if (!previous.sections.length) return;
  const before = new Y.Doc(), after = new Y.Doc();
  try {
    Y.applyUpdate(before, previous.state);
    Y.applyUpdate(after, current.state);
    // Metadata Save is not admitted as raw collaboration. Equal final values
    // must not hide replacement ownership or temporary native list edits.
    if (JSON.stringify(metadataSignature(before)) !== JSON.stringify(metadataSignature(after))) throw invalid();
    for (const section of previous.sections) {
      const old = record(before, "sections", section.id), next = record(after, "sections", section.id);
      sameIntegratedType(old, next);
      for (const field of ["title", "blockOrder"])
        sameIntegratedType(old.get(field), next.get(field));
    }
    if (before.getMap("draft").get("kind") === "document") {
      const oldBlocks = before.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>, newBlocks = after.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>;
      for (const [id, old] of oldBlocks) {
        const next = newBlocks.get(id);
        if (!next)
          continue;
        sameIntegratedType(old, next);
        if (old.get("type") === "header") sameIntegratedType(old.get("title"), next.get("title"));
        else if (old.get("type") !== "divider" && old.get("type") !== "gif") sameIntegratedType(old.get("body"), next.get("body"));
        if (old.get("type") === "step") {
          for (const field of ["title", "altText", "annotations"])
            sameIntegratedType(old.get(field), next.get(field));
          const marks = old.get("annotations") as Y.Array<unknown>, currentMarks = next.get("annotations") as Y.Array<unknown>;
          if (marks.length !== currentMarks.length) throw invalid();
          for (let index = 0; index < marks.length; index++) {
            // Public relative positions expose the stable integrated list Item,
            // so canonically equal delete/reinsert cannot bypass semantic Save.
            const a = Y.createRelativePositionFromTypeIndex(marks, index).item;
            const b = Y.createRelativePositionFromTypeIndex(currentMarks, index).item;
            if (!a || !b || a.client !== b.client || a.clock !== b.clock) throw invalid();
          }
        }
      }
    }
  }
  finally {
    before.destroy();
    after.destroy();
  }
}

function metadataSignature(doc: Y.Doc) {
  const root = doc.getMap("draft"), tags = root.get("tags");
  if (!(tags instanceof Y.Array)) throw invalid();
  const runs: { client: number; clock: number; length: number; deleted: boolean }[] = [];
  for (let item = tags._start; item; item = item.right) {
    const last = runs.at(-1);
    if (last && last.client === item.id.client && last.clock + last.length === item.id.clock && last.deleted === item.deleted) last.length += item.length;
    else runs.push({ client: item.id.client, clock: item.id.clock, length: item.length, deleted: item.deleted });
  }
  return {
    fields: ["locale", "tags"].map(key => {
      const item = root._map.get(key);
      if (!item) throw invalid();
      return { key, id: item.id, deleted: item.deleted };
    }),
    tags: { id: tags._item?.id, runs, values: tags.toArray() },
  };
}
