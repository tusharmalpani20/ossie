import * as Y from "yjs";

type StackItem = Y.UndoManager["undoStack"][number];
type IdRun = { client: number; clock: number; length: number };
type Boundary = Map<string, IdRun[]>;

/** Character identity matters even when a server rewrite restores equal text. */
export class NativeAltBoundary {
  private readonly boundaries = new WeakMap<StackItem, Boundary>();
  constructor(private readonly doc: Y.Doc) { }

  capture(item: StackItem, changed: Map<Y.AbstractType<any>, unknown>) {
    const blocks = this.doc.getMap("draft").get("blocks");
    if (!(blocks instanceof Y.Map)) return;
    const boundary = this.boundaries.get(item) ?? new Map<string, IdRun[]>();
    for (const [id, block] of blocks) {
      if (!(block instanceof Y.Map) || block.get("type") !== "step") continue;
      const text = block.get("altText");
      if (text instanceof Y.Text && changed.has(text))
        boundary.set(id, visibleRuns(text));
    }
    this.boundaries.set(item, boundary);
  }

  available(item: StackItem) {
    const boundary = this.boundaries.get(item);
    if (!boundary) return true;
    const blocks = this.doc.getMap("draft").get("blocks");
    if (!(blocks instanceof Y.Map)) return boundary.size === 0;
    for (const [id, expected] of boundary) {
      const block = blocks.get(id);
      const text = block instanceof Y.Map ? block.get("altText") : null;
      if (!(text instanceof Y.Text)) return false;
      const live = visibleRuns(text);
      // An empty boundary has no surviving actor characters to lose. Native
      // deletion Undo may restore own text alongside peer insertions.
      let runIndex = 0;
      let offset = 0;
      for (const run of expected) {
        for (let index = 0; index < run.length; index++) {
          const resolved = resolve(this.doc, run.client, run.clock + index);
          if (!resolved) return false;
          while (runIndex < live.length) {
            const candidate = live[runIndex]!;
            const clock = candidate.clock + offset;
            if (candidate.client === resolved.client && clock === resolved.clock) break;
            if (++offset === candidate.length) { runIndex++; offset = 0; }
          }
          if (runIndex === live.length) return false;
          if (++offset === live[runIndex]!.length) { runIndex++; offset = 0; }
        }
      }
    }
    return true;
  }
}

function visibleRuns(text: Y.Text): IdRun[] {
  const runs: IdRun[] = [];
  // Pinned Yjs 13.6.33 Item traversal avoids an O(n²) relative-position scan.
  for (let item = text._start; item; item = item.right) {
    if (item.deleted || !item.countable) continue;
    const previous = runs.at(-1);
    if (previous && previous.client === item.id.client &&
      previous.clock + previous.length === item.id.clock) previous.length += item.length;
    else runs.push({ client: item.id.client, clock: item.id.clock, length: item.length });
  }
  return runs;
}

function resolve(doc: Y.Doc, client: number, clock: number): Y.ID | null {
  let id = Y.createID(client, clock);
  const seen = new Set<string>();
  while (true) {
    const key = `${id.client}:${id.clock}`;
    if (seen.has(key)) return null;
    seen.add(key);
    const item = Y.getItem(doc.store, id);
    if (!(item instanceof Y.Item)) return null;
    if (!item.redone) return item.deleted ? null : id;
    id = Y.createID(item.redone.client, item.redone.clock + id.clock - item.id.clock);
  }
}
