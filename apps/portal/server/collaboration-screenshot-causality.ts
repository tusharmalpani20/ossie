import type { TransactionSQL } from "bun";
import * as Y from "yjs";
import { documentStepRecords, type Draft, type DocumentStep } from "@ossie/shared";
type Saved = {
    state: Uint8Array;
    draft: Draft;
};
type Run = {
    client: number;
    clock: number;
    length: number;
};
function steps(saved: Saved) {
    const doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, saved.state);
        return new Map(documentStepRecords(doc).map(record => [record.id, record]));
    } finally { doc.destroy(); }
}
function target(step: DocumentStep) {
    return JSON.stringify({ assetId: step.assetId, annotations: step.annotations, altText: step.altText, decorative: step.decorative ?? false, crop: step.crop ?? null });
}
function visibleRuns(doc: Y.Doc, id: string): Run[] {
    const blocks = doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>;
    const text = blocks.get(id)?.get('altText');
    if (!(text instanceof Y.Text))
        throw new Error('Validated Step has no alt text');
    const runs: Run[] = [];
    // Pinned Yjs 13.6.33 traversal (also used by actor Undo): merge splits of the
    // same original live characters. Public per-character relative positions are
    // equivalent but quadratic for maximally fragmented 1000-character labels.
    for (let item = text._start; item; item = item.right) {
        if (item.deleted || !item.countable)
            continue;
        const last = runs.at(-1);
        if (last && last.client === item.id.client && last.clock + last.length === item.id.clock)
            last.length += item.length;
        else
            runs.push({ client: item.id.client, clock: item.id.clock, length: item.length });
    }
    return runs;
}
export function changedScreenshotSteps(previous: Saved, current: Saved): string[] {
    const before = steps(previous), after = steps(current), changed: string[] = [], equal: string[] = [];
    for (const [id, old] of before) {
        const next = after.get(id);
        if (!next)
            continue;
        if (old.deleted !== next.deleted || target(old.step) !== target(next.step))
            changed.push(id);
        else
            equal.push(id);
    }
    if (!equal.length)
        return changed;
    const a = new Y.Doc(), b = new Y.Doc();
    try {
        Y.applyUpdate(a, previous.state);
        Y.applyUpdate(b, current.state);
        for (const id of equal)
            if (JSON.stringify(visibleRuns(a, id)) !== JSON.stringify(visibleRuns(b, id)))
                changed.push(id);
    }
    finally {
        a.destroy();
        b.destroy();
    }
    return changed;
}
export async function persistScreenshotCausality(tx: TransactionSQL, actorId: string, contentId: string, generation: number, previous: Saved, current: Saved) {
    for (const stepId of changedScreenshotSteps(previous, current))
        await tx `INSERT INTO document_screenshot_watermarks(content_id,generation,step_id,actor_id)
   VALUES(${contentId},${generation},${stepId},${actorId}) ON CONFLICT(content_id,generation,step_id,actor_id)
   DO UPDATE SET sequence=nextval('document_screenshot_causal_sequence')`;
}
