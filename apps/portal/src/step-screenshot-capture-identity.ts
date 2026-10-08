import * as Y from 'yjs';
import { decodeDraft } from '@ossie/shared';

export type StepScreenshotCaptureIdentity = Readonly<{ room: object; step: Y.Map<unknown>; sequence: number }>;
const fields = new Set(['assetId', 'altText', 'annotations', 'crop', 'decorative', 'deleted', 'id', 'type']);
/** Observe native screenshot state without changing Yjs or treating prose/order as screenshot state. */
export class StepScreenshotCaptureIdentities {
  private room = {};
  private active = true;
  private counters = new Map<string, number>();
  private tokens = new Map<string, StepScreenshotCaptureIdentity>();
  private visible = new Map<string, boolean>();
  private root: Y.Map<unknown>;
  constructor(private doc: Y.Doc) {
    this.root = doc.getMap('draft');
    this.root.observeDeep(this.changed);
  }
  private changed = (events: Y.YEvent<Y.AbstractType<any>>[]) => {
    // No target has been prepared in this room yet; no old token can revive.
    if (!this.visible.size) return;
    const changed = new Set<string>();
    for (const event of events) {
      const path = event.path;
      if (!path.length && event instanceof Y.YMapEvent && event.keysChanged.has('blocks')) {
        for (const id of this.tokens.keys()) changed.add(id);
      } else if (path[0] === 'blocks') {
        if (path.length === 1 && event instanceof Y.YMapEvent) {
          for (const id of event.keysChanged) changed.add(id);
        } else if (typeof path[1] === 'string') {
          if (path.length === 2 && event instanceof Y.YMapEvent && [...event.keysChanged].some(key => fields.has(key))
            || path.length > 2 && fields.has(String(path[2]))) changed.add(path[1]);
        }
      }
    }
    // A Step leaving/re-entering the visible canonical tree must not revive a
    // token even when its retained map and final screenshot bytes are equal.
    const visible = this.visibleSteps();
    for (const [id, wasVisible] of this.visible) if (visible.has(id) !== wasVisible) changed.add(id);
    for (const id of changed) {
      this.counters.set(id, (this.counters.get(id) ?? 0) + 1);
      this.tokens.delete(id);
    }
    for (const id of this.visible.keys()) this.visible.set(id, visible.has(id));
  };
  private visibleSteps() {
    try {
      const draft = decodeDraft(Y.encodeStateAsUpdate(this.doc));
      return new Set(draft.kind === 'document' ? draft.sections.flatMap(section => section.blocks.filter(block => block.type === 'step').map(block => block.id)) : []);
    } catch { return new Set<string>(); }
  }
  get(id: string): StepScreenshotCaptureIdentity | null {
    if (!this.active) return null;
    const blocks = this.root.get('blocks'), step = blocks instanceof Y.Map ? blocks.get(id) : null;
    const visible = this.visibleSteps().has(id);
    this.visible.set(id, visible);
    if (!(step instanceof Y.Map) || !visible || step.get('type') !== 'step' || step.get('assetId') !== null) return null;
    let token = this.tokens.get(id);
    if (!token || token.step !== step) {
      token = Object.freeze({ room: this.room, step, sequence: this.counters.get(id) ?? 0 });
      this.tokens.set(id, token);
    }
    return token;
  }
  dispose() {
    this.active = false; this.root.unobserveDeep(this.changed);
    this.tokens.clear(); this.counters.clear(); this.visible.clear();
  }
}
