import * as Y from "yjs";
import { materializeDraftBody } from "@ossie/shared";

function nativeIdentity(type: Y.AbstractType<any>) {
  return type._item ? [type._item.id.client, type._item.id.clock] : null;
}

function survivingRuns(type: Y.AbstractType<any>) {
  const runs: { client: number; clock: number; length: number }[] = [];
  // Canonical JSON erases XML/character identity. Merge harmless item splits,
  // but retain all surviving ownership so equal-value hidden rewrites are denied.
  for (let item = type._start; item; item = item.right) {
    if (item.deleted || !item.countable) continue;
    const last = runs.at(-1);
    if (last && last.client === item.id.client && last.clock + last.length === item.id.clock)
      last.length += item.length;
    else runs.push({ client: item.id.client, clock: item.id.clock, length: item.length });
  }
  return runs;
}

function textBodyOwnership(type: Y.XmlFragment | Y.XmlElement | Y.XmlText): unknown {
  const runs = survivingRuns(type);
  return type instanceof Y.XmlText ? runs : {
    runs,
    children: type.toArray().map(child => child instanceof Y.XmlElement || child instanceof Y.XmlText
      ? textBodyOwnership(child) : child),
  };
}

/** Visible local prose may be invalid until Undo corrects it; hidden prose never may. */
export function nativeTextBoundary(doc: Y.Doc) {
  const blocks = doc.getMap("draft").get("blocks");
  if (!(blocks instanceof Y.Map)) return [];
  return [...blocks].flatMap(([id, block]) => {
    if (!(block instanceof Y.Map) || block.get("type") !== "text") return [];
    const deleted = block.get("deleted") === true;
    const body = block.get("body");
    if (!(body instanceof Y.XmlFragment)) throw new Error("Invalid Text body");
    return [
      {
        id,
        managed: block.has("deleted"),
        deleted,
        mapIdentity: nativeIdentity(block),
        bodyIdentity: nativeIdentity(body),
        body: deleted ? materializeDraftBody(body) : undefined,
        ownership: deleted ? textBodyOwnership(body) : undefined,
      },
    ];
  });
}

/** Hidden Steps are immutable; active invalid prose must remain Undo-correctable. */
export function nativeStepBoundary(doc: Y.Doc) {
  const blocks = doc.getMap("draft").get("blocks");
  if (!(blocks instanceof Y.Map)) return [];
  return [...blocks].flatMap(([id, block]) => {
    if (!(block instanceof Y.Map) || block.get("type") !== "step") return [];
    const deleted = block.get("deleted") === true;
    const title = block.get("title"), alt = block.get("altText"), body = block.get("body"), annotations = block.get("annotations");
    if (!(title instanceof Y.Text) || !(alt instanceof Y.Text) || !(body instanceof Y.XmlFragment) || !(annotations instanceof Y.Array))
      throw new Error("Invalid Step containers");
    return [{
      id, managed: block.has("deleted"), deleted,
      mapIdentity: nativeIdentity(block), titleIdentity: nativeIdentity(title),
      altIdentity: nativeIdentity(alt), bodyIdentity: nativeIdentity(body), annotationsIdentity: nativeIdentity(annotations),
      // Active invalid prose remains Undo-correctable. Hidden values and every
      // surviving native ownership run must stay fixed even after equal rewrites.
      payload: deleted ? JSON.stringify(block.toJSON()) : undefined,
      ownership: deleted ? {
        source: block._map.get("sourceUrl")?.id,
        title: survivingRuns(title), alt: survivingRuns(alt), body: textBodyOwnership(body),
        annotations: survivingRuns(annotations),
      } : undefined,
    }];
  }).sort((a, b) => a.id.localeCompare(b.id));
}

/** Native prose history must not alter managed callout identity or membership. */
export function nativeCalloutBoundary(doc: Y.Doc) {
  const root = doc.getMap("draft"), blocks = root.get("blocks"), sections = root.get("sections");
  if (!(blocks instanceof Y.Map) || !(sections instanceof Y.Map)) return [];
  const identity = (type: Y.AbstractType<any>) => type._item ?
    [type._item.id.client, type._item.id.clock] : null;
  return [...blocks].flatMap(([id, block]) => {
    if (!(block instanceof Y.Map) || !["tip", "alert"].includes(String(block.get("type")))) return [];
    const deleted = block.get("deleted") === true;
    const body = block.get("body");
    if (!(body instanceof Y.XmlFragment)) throw new Error("Invalid callout body");
    const membership = [...sections].flatMap(([sectionId, section]) => {
      if (!(section instanceof Y.Map)) return [];
      const order = section.get("blockOrder");
      if (!(order instanceof Y.Array)) return [];
      const ids = order.toArray(), index = ids.indexOf(id);
      return index < 0 ? [] : [{ sectionId, previous: ids[index - 1] ?? null, next: ids[index + 1] ?? null }];
    });
    return [{
      id, type: block.get("type"), managed: block.has("deleted"), deleted,
      mapIdentity: identity(block), bodyIdentity: identity(body), membership,
      // Active invalid prose can be corrected. Hidden payload is never editable.
      payload: deleted ? JSON.stringify(block.toJSON()) : undefined
    }];
  }).sort((a, b) => a.id.localeCompare(b.id));
}

/** Native prose history must not alter managed Header identity or membership. */
export function nativeHeaderBoundary(doc: Y.Doc) {
  const root = doc.getMap("draft"), blocks = root.get("blocks"), sections = root.get("sections");
  if (!(blocks instanceof Y.Map) || !(sections instanceof Y.Map)) return [];
  const identity = (type: Y.AbstractType<any>) => type._item ?
    [type._item.id.client, type._item.id.clock] : null;
  return [...blocks].flatMap(([id, block]) => {
    if (!(block instanceof Y.Map) || block.get("type") !== "header") return [];
    const deleted = block.get("deleted") === true;
    const title = block.get("title");
    if (!(title instanceof Y.Text)) throw new Error("Invalid Header title");
    const membership = [...sections].flatMap(([sectionId, section]) => {
      if (!(section instanceof Y.Map)) return [];
      const order = section.get("blockOrder");
      if (!(order instanceof Y.Array)) return [];
      const ids = order.toArray(), index = ids.indexOf(id);
      return index < 0 ? [] : [{ sectionId, previous: ids[index - 1] ?? null, next: ids[index + 1] ?? null }];
    });
    return [{
      id, type: block.get("type"), managed: block.has("deleted"), deleted,
      mapIdentity: identity(block), titleIdentity: identity(title), membership,
      // Active invalid titles can be corrected. Hidden payload is never editable.
      payload: deleted ? JSON.stringify(block.toJSON()) : undefined
    }];
  }).sort((a, b) => a.id.localeCompare(b.id));
}

/** Native prose history must not alter managed Divider identity or membership. */
export function nativeDividerBoundary(doc: Y.Doc) {
  const root = doc.getMap("draft"), blocks = root.get("blocks"), sections = root.get("sections");
  if (!(blocks instanceof Y.Map) || !(sections instanceof Y.Map)) return [];
  const identity = (type: Y.AbstractType<any>) => type._item ?
    [type._item.id.client, type._item.id.clock] : null;
  return [...blocks].flatMap(([id, block]) => {
    if (!(block instanceof Y.Map) || block.get("type") !== "divider") return [];
    const deleted = block.get("deleted") === true;
    const membership = [...sections].flatMap(([sectionId, section]) => {
      if (!(section instanceof Y.Map)) return [];
      const order = section.get("blockOrder");
      if (!(order instanceof Y.Array)) return [];
      const ids = order.toArray();
      return ids.includes(id) ? [{ sectionId, order: ids }] : [];
    });
    return [{
      id, type: block.get("type"), managed: block.has("deleted"), deleted,
      mapIdentity: identity(block), membership,
      // Divider payload is fixed and must never enter native label/body history.
      payload: deleted ? JSON.stringify(block.toJSON()) : undefined
    }];
  }).sort((a, b) => a.id.localeCompare(b.id));
}

/** Parent-owned hidden blocks freeze native ownership, including legacy callout titles/bodies. */
function hiddenSectionChildren(doc: Y.Doc, order: Y.Array<string>) {
  const blocks = doc.getMap("draft").get("blocks");
  if (!(blocks instanceof Y.Map)) throw new Error("Invalid Section blocks");
  return order.toArray().map(id => {
    const block = blocks.get(id);
    if (!(block instanceof Y.Map)) throw new Error("Invalid retained Section child");
    const native = [...block].flatMap(([key, value]) => {
      if (value instanceof Y.XmlFragment) return [{ key, identity: nativeIdentity(value), ownership: textBodyOwnership(value) }];
      if (value instanceof Y.Text || value instanceof Y.Array) return [{ key, identity: nativeIdentity(value), ownership: survivingRuns(value) }];
      return [];
    }).sort((a, b) => a.key.localeCompare(b.key));
    return { id, identity: nativeIdentity(block), payload: block.toJSON(), native,
      source: block.get("type") === "step" ? block._map.get("sourceUrl")?.id : undefined };
  });
}

/** Freeze retained containers; only hidden values/ownership are immutable. */
export function nativeSectionBoundary(doc: Y.Doc) {
  const sections = doc.getMap("draft").get("sections");
  if (!(sections instanceof Y.Map)) return [];
  return [...sections].map(([id, section]) => {
    if (!(section instanceof Y.Map)) throw new Error("Invalid Section");
    const deleted = section.get("deleted") === true;
    const title = section.get("title"), order = section.get("blockOrder");
    if (!(title instanceof Y.Text) || !(order instanceof Y.Array))
      throw new Error("Invalid Section containers");
    return {
      id, managed: section.has("deleted"), deleted,
      mapIdentity: nativeIdentity(section), titleIdentity: nativeIdentity(title),
      orderIdentity: nativeIdentity(order),
      title: deleted ? title.toString() : undefined,
      order: deleted ? order.toArray() : undefined,
      ownership: deleted ? { title: survivingRuns(title), order: survivingRuns(order), children: hiddenSectionChildren(doc, order) } : undefined,
    };
  }).sort((a, b) => a.id.localeCompare(b.id));
}

/** Native prose history must not alter managed Gif identity or membership. */
export function nativeGifBoundary(doc: Y.Doc) {
  const root = doc.getMap("draft"), blocks = root.get("blocks"), sections = root.get("sections");
  if (!(blocks instanceof Y.Map) || !(sections instanceof Y.Map)) return [];
  const identity = (type: Y.AbstractType<any>) => type._item ?
    [type._item.id.client, type._item.id.clock] : null;
  return [...blocks].flatMap(([id, block]) => {
    if (!(block instanceof Y.Map) || block.get("type") !== "gif") return [];
    // toJSON erases Y.Text representation. Frozen GIF fields must remain
    // primitive values even before a native inverse repairs another label.
    if (block.get("id") !== id || typeof block.get("assetId") !== "string" || typeof block.get("altText") !== "string" ||
      (block.has("decorative") && block.get("decorative") !== true))
      throw new Error("Invalid frozen GIF payload");
    const deleted = block.get("deleted") === true;
    const membership = [...sections].flatMap(([sectionId, section]) => {
      if (!(section instanceof Y.Map)) return [];
      const order = section.get("blockOrder");
      if (!(order instanceof Y.Array)) return [];
      const ids = order.toArray();
      return ids.includes(id) ? [{ sectionId, order: ids }] : [];
    });
    return [{
      id, type: block.get("type"), managed: block.has("deleted"), deleted,
      mapIdentity: identity(block), membership,
      // Gif payload is fixed and must never enter native label/body history.
      payload: JSON.stringify(block.toJSON())
    }];
  }).sort((a, b) => a.id.localeCompare(b.id));
}
