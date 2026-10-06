import * as Y from 'yjs';
import type { DemoDraft, DemoGuide, DemoGuideInput } from './draft-types';
import { draftId, draftString, draftPosition, invalidDraft, materializeDraft, materializeDemoGuide, DRAFT_MAX_ACTIONS } from './draft-validation';
import { validateDemoGuideDestination } from './demo-guide-destination';
import { validateDemoGuidePlacement, type DemoGuidePlacement } from './demo-guide-operations';
import { DocumentMoveConflict } from './document-ordering';
export type DemoGuideRecord = {
    id: string;
    screenId: string;
    managed: boolean;
    deleted: boolean;
    guide: DemoGuide;
};
export function validateDemoGuideInput(value: unknown): DemoGuideInput {
    if (!value || typeof value !== 'object' || Array.isArray(value))
        return invalidDraft();
    const p = value as Record<string, unknown>;
    if (Object.keys(p).length !== 4 || Object.keys(p).some(k => !['title', 'accessibleText', 'point', 'destination'].includes(k)))
        return invalidDraft();
    const label = (v: unknown) => {
        const s = draftString(v, 1, 1000).trim();
        if (!s || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(s))
            return invalidDraft();
        return s;
    };
    const point = p.point as Record<string, unknown>;
    if (!point || typeof point !== 'object' || Array.isArray(point) || Object.keys(point).length !== 2 || Object.keys(point).some(k => k !== 'x' && k !== 'y'))
        return invalidDraft();
    return { title: label(p.title), accessibleText: label(p.accessibleText), point: { x: draftPosition(point.x), y: draftPosition(point.y) }, destination: validateDemoGuideDestination(p.destination) };
}
export function initialDemoGuide(id: string, input: DemoGuideInput): DemoGuide {
    const p = validateDemoGuideInput(input);
    return { id: draftId(id), type: 'guide', title: p.title, body: '', accessibleText: p.accessibleText, point: p.point, trigger: 'click', enabled: true, destination: p.destination };
}
export function canonicalInitialDemoGuide(id: string, input: DemoGuideInput) {
    return JSON.stringify(initialDemoGuide(id, input));
}
export function demoGuideRecords(doc: Y.Doc): DemoGuideRecord[] {
    if (materializeDraft(doc).kind !== 'demo')
        return [];
    const root = doc.getMap('draft'), screens = root.get('screens') as Y.Map<Y.Map<unknown>>, guides = root.get('overlays') as Y.Map<Y.Map<unknown>>;
    return [...guides].filter(([, map]) => map.get('type') === 'guide').map(([id, map]) => {
        const owner = map.get('screenId') as string | undefined;
        const screenId = owner ?? [...screens].find(([, s]) => (s.get('overlayOrder') as Y.Array<string>).toArray().includes(id))?.[0];
        if (!screenId)
            return invalidDraft();
        return { id, screenId, managed: map.has('deleted'), deleted: map.get('deleted') === true, guide: materializeDemoGuide(id, map) };
    }).sort((a, b) => a.id.localeCompare(b.id));
}
export function demoGuidePlacement(draft: DemoDraft, id: string): DemoGuidePlacement {
    draftId(id);
    for (const c of draft.chapters)
        for (const s of c.screens) {
            const i = s.overlays.findIndex(g => g.id === id);
            if (i >= 0 && s.overlays[i]!.type === 'guide')
                return { screenId: s.id, previousGuideId: s.overlays[i - 1]?.id ?? null, nextGuideId: s.overlays[i + 1]?.id ?? null };
        }
    throw new DocumentMoveConflict();
}
function state(doc: Y.Doc, origin: object) {
    if (!origin || typeof origin !== 'object')
        return invalidDraft();
    const draft = materializeDraft(doc);
    if (draft.kind !== 'demo')
        return invalidDraft();
    const root = doc.getMap('draft');
    return { draft, root, screens: root.get('screens') as Y.Map<Y.Map<unknown>>, guides: root.get('overlays') as Y.Map<Y.Map<unknown>> };
}
function gap(draft: DemoDraft, raw: DemoGuidePlacement) {
    const placement = validateDemoGuidePlacement(raw), screen = draft.chapters.flatMap(c => c.screens).find(s => s.id === placement.screenId);
    if (!screen)
        throw new DocumentMoveConflict();
    const ids = screen.overlays.map(g => g.id), index = placement.nextGuideId === null ? ids.length : ids.indexOf(placement.nextGuideId);
    if (index < 0 || (ids[index - 1] ?? null) !== placement.previousGuideId || (ids[index] ?? null) !== placement.nextGuideId)
        throw new DocumentMoveConflict();
    return { placement, index };
}
export function createDemoGuide(doc: Y.Doc, id: string, input: DemoGuideInput, raw: DemoGuidePlacement, origin: object) {
    const guide = initialDemoGuide(id, input), { draft, root, guides, screens } = state(doc, origin);
    if (['overlays', 'screens', 'chapters'].some(k => (root.get(k) as Y.Map<unknown>).has(id)) || guides.size >= DRAFT_MAX_ACTIONS)
        return invalidDraft();
    const { placement, index } = gap(draft, raw);
    doc.transact(() => {
        guides.set(id, new Y.Map<unknown>([['id', id], ['type', 'guide'], ['title', new Y.Text(guide.title)], ['body', new Y.Text()], ['accessibleText', new Y.Text(guide.accessibleText)], ['point', new Y.Map(Object.entries(guide.point))], ['trigger', 'click'], ['enabled', true], ['destination', new Y.Map(Object.entries(guide.destination))], ['screenId', placement.screenId], ['deleted', false]]));
        (screens.get(placement.screenId)!.get('overlayOrder') as Y.Array<string>).insert(index, [id]);
    }, origin);
    return { placement, guide };
}
export function removeDemoGuide(doc: Y.Doc, id: string, raw: DemoGuidePlacement, origin: object) {
    const { draft, guides, screens } = state(doc, origin), placement = validateDemoGuidePlacement(raw), map = guides.get(draftId(id));
    if (!map || map.get('deleted') !== false || map.get('screenId') !== placement.screenId || JSON.stringify(demoGuidePlacement(draft, id)) !== JSON.stringify(placement))
        throw new DocumentMoveConflict();
    const guide = materializeDemoGuide(id, map), order = screens.get(placement.screenId)!.get('overlayOrder') as Y.Array<string>;
    doc.transact(() => {
        order.delete(order.toArray().indexOf(id), 1);
        map.set('deleted', true);
    }, origin);
    return { placement, guide };
}
export function restoreDemoGuide(doc: Y.Doc, id: string, raw: DemoGuidePlacement, origin: object) {
    const { draft, guides, screens } = state(doc, origin), map = guides.get(draftId(id));
    if (!map || map.get('deleted') !== true || map.get('screenId') !== raw.screenId)
        throw new DocumentMoveConflict();
    const { placement, index } = gap(draft, raw), guide = materializeDemoGuide(id, map);
    doc.transact(() => {
        map.set('deleted', false);
        (screens.get(placement.screenId)!.get('overlayOrder') as Y.Array<string>).insert(index, [id]);
    }, origin);
    return { placement, guide };
}
/** Ordinary deletion adopts captured ownership without replacing native containers. */
export function deleteDemoGuide(doc: Y.Doc, id: string, raw: DemoGuidePlacement, origin: object) {
    const { draft, guides, screens } = state(doc, origin), placement = validateDemoGuidePlacement(raw), map = guides.get(draftId(id));
    if (!map || map.get('deleted') === true || JSON.stringify(demoGuidePlacement(draft, id)) !== JSON.stringify(placement)
        || map.has('screenId') && map.get('screenId') !== placement.screenId)
        throw new DocumentMoveConflict();
    const guide = materializeDemoGuide(id, map), order = screens.get(placement.screenId)!.get('overlayOrder') as Y.Array<string>;
    doc.transact(() => {
        if (!map.has('screenId'))
            map.set('screenId', placement.screenId);
        order.delete(order.toArray().indexOf(id), 1);
        map.set('deleted', true);
    }, origin);
    return { placement, guide };
}
export const restoreDeletedDemoGuide = restoreDemoGuide;
