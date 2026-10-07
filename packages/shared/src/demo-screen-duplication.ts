import * as Y from 'yjs';
import type { DemoOverlay, DemoScreen } from './draft-types';
import { DRAFT_MAX_ACTIONS, DRAFT_MAX_STATE_BYTES, draftId, invalidDraft, materializeDraft } from './draft-validation';
import { DocumentMoveConflict } from './document-ordering';
import { cloneNativeValue } from './native-value-clone';
import {createDemoCardNative} from './demo-card-model';
import { validateDemoScreenPlacement, type DemoScreenPlacement } from './demo-screen-operations';

/** Copy materialized content without initial-input normalization or shared nested objects. */
export function copiedDemoScreen(source: DemoScreen, newScreenId: string, newGuideIds: string[]): DemoScreen {
    draftId(newScreenId);
    if (!Array.isArray(newGuideIds) || newGuideIds.length !== source.overlays.length) return invalidDraft();
    const oldIds = new Set([draftId(source.id), ...source.overlays.map(guide => draftId(guide.id))]);
    const freshIds = [newScreenId, ...newGuideIds.map(draftId)];
    if (new Set(freshIds).size !== freshIds.length || freshIds.some(id => oldIds.has(id))) return invalidDraft();
    const overlays = source.overlays.map((guide, index): DemoOverlay => {
            if (guide.type === 'text') return {id:newGuideIds[index]!,type:'text',title:guide.title,body:structuredClone(guide.body),rect:{...guide.rect},enabled:true};
            if (guide.type === 'highlight') return { id:newGuideIds[index]!, type:'highlight', title:guide.title, tooltip:guide.tooltip,
                rect:{...guide.rect}, style:guide.style, intensity:guide.intensity, color:guide.color, enabled:true };
            const destination = guide.destination.type === 'screen' && guide.destination.screenId === source.id
                ? { type: 'screen' as const, screenId: newScreenId } : { ...guide.destination };
            if (guide.type === 'cta') return { id: newGuideIds[index]!, type: 'cta', title: guide.title,
                accessibleText: guide.accessibleText, rect: { ...guide.rect }, trigger: guide.trigger,
                enabled: guide.enabled, destination, style: guide.style };
            return { id: newGuideIds[index]!, type: guide.type, title: guide.title, body: guide.body,
                accessibleText: guide.accessibleText, point: { ...guide.point }, trigger: guide.trigger, enabled: guide.enabled,
                destination,
                ...(guide.appearance && (guide.appearance.placement !== 'auto' || !guide.appearance.pointerVisible) ? { appearance: { ...guide.appearance } } : {}),
            };
        });
    if ('cardKind' in source) {
        const action=overlays[0];
        if(overlays.length!==1 || !action || action.type!=='cta') return invalidDraft();
        return {id:newScreenId,title:source.title,cardKind:source.cardKind,body:structuredClone(source.body),overlays:[action]};
    }
    return {
        id: newScreenId, title: source.title, assetId: source.assetId, altText: source.altText,
        width: source.width, height: source.height, fit: source.fit, overlays,
        ...(source.crop ? { crop: { ...source.crop } } : {}),
    };
}
function guideMap(guide: DemoOverlay, screenId: string, source: Y.Map<unknown>): Y.Map<unknown> {
    if (guide.type === 'text') {
        // Rich bodies have nested XML/formatting. Clone the validated native source
        // instead of reconstructing it from JSON or passing it through Guide text.
        const copy = cloneNativeValue(source) as Y.Map<unknown>;
        copy.set('id', guide.id); copy.set('screenId', screenId); copy.set('deleted', false);
        return copy;
    }
    if (guide.type === 'highlight') return new Y.Map<unknown>([
        ['id',guide.id], ['type','highlight'], ['title',new Y.Text(guide.title)], ['tooltip',new Y.Text(guide.tooltip)],
        ['rect',new Y.Map(Object.entries(guide.rect))], ['style',guide.style], ['intensity',guide.intensity], ['color',guide.color],
        ['enabled',true], ['screenId',screenId], ['deleted',false],
    ]);
    if (guide.type === 'cta') return new Y.Map<unknown>([
        ['id', guide.id], ['type', guide.type], ['title', new Y.Text(guide.title)],
        ['accessibleText', new Y.Text(guide.accessibleText)], ['rect', new Y.Map(Object.entries(guide.rect))],
        ['trigger', guide.trigger], ['enabled', guide.enabled], ['destination', new Y.Map(Object.entries(guide.destination))],
        ['style', guide.style], ['screenId', screenId], ['deleted', false],
    ]);
    const entries: [string, unknown][] = [
        ['id', guide.id], ['type', guide.type], ['title', new Y.Text(guide.title)], ['body', new Y.Text(guide.body)],
        ['accessibleText', new Y.Text(guide.accessibleText)], ['point', new Y.Map(Object.entries(guide.point))],
        ['trigger', guide.trigger], ['enabled', guide.enabled], ['destination', new Y.Map(Object.entries(guide.destination))],
        ['screenId', screenId], ['deleted', false],
    ];
    if (guide.appearance?.placement && guide.appearance.placement !== 'auto') entries.push(['bubblePlacement', guide.appearance.placement]);
    if (guide.appearance?.pointerVisible === false) entries.push(['pointerVisible', false]);
    return new Y.Map(entries);
}
function insertCopy(doc: Y.Doc, screen: DemoScreen, sourceIds: string[], placement: DemoScreenPlacement, index: number, origin: object) {
    const root = doc.getMap('draft'), screens = root.get('screens') as Y.Map<Y.Map<unknown>>,
        guides = root.get('overlays') as Y.Map<Y.Map<unknown>>, chapters = root.get('chapters') as Y.Map<Y.Map<unknown>>;
    doc.transact(() => {
        for (const [i, guide] of screen.overlays.entries()) guides.set(guide.id, guideMap(guide, screen.id, guides.get(sourceIds[i]!)!));
        const order = new Y.Array<string>(); order.push(screen.overlays.map(guide => guide.id));
        screens.set(screen.id, 'cardKind' in screen ? createDemoCardNative(screen).screen : new Y.Map<unknown>([
            ['id', screen.id], ['title', new Y.Text(screen.title)], ['assetId', screen.assetId], ['altText', new Y.Text(screen.altText)],
            ['width', screen.width], ['height', screen.height], ['fit', screen.fit], ['overlayOrder', order], ['deleted', false],
            ...(screen.crop ? [['crop', { ...screen.crop }] as [string, unknown]] : []),
        ]));
        (chapters.get(placement.chapterId)!.get('screenOrder') as Y.Array<string>).insert(index, [screen.id]);
    }, origin);
}
/** Validate the complete retained state before allocating anything in the caller's document. */
export function duplicateDemoScreen(doc: Y.Doc, newScreenId: string, sourceScreenId: string, newGuideIds: string[], raw: DemoScreenPlacement, origin: object): { screen: DemoScreen; placement: DemoScreenPlacement } {
    if (!origin || typeof origin !== 'object') return invalidDraft();
    const draft = materializeDraft(doc);
    if (draft.kind !== 'demo') return invalidDraft();
    const source = draft.chapters.flatMap(chapter => chapter.screens).find(screen => screen.id === draftId(sourceScreenId));
    if (!source) throw new DocumentMoveConflict();
    const screen = copiedDemoScreen(source, newScreenId, newGuideIds), root = doc.getMap('draft');
    const records = ['screens', 'chapters', 'overlays'].map(key => root.get(key) as Y.Map<unknown>);
    const ids = [screen.id, ...screen.overlays.map(guide => guide.id)];
    if (ids.some(id => records.some(map => map.has(id))) || records[0]!.size + 1 > DRAFT_MAX_ACTIONS || records[2]!.size + screen.overlays.length > DRAFT_MAX_ACTIONS) return invalidDraft();
    const placement = validateDemoScreenPlacement(raw), chapter = draft.chapters.find(chapter => chapter.id === placement.chapterId);
    if (!chapter) throw new DocumentMoveConflict();
    const order = chapter.screens.map(screen => screen.id), index = placement.nextScreenId === null ? order.length : order.indexOf(placement.nextScreenId);
    if (index < 0 || (order[index - 1] ?? null) !== placement.previousScreenId || (order[index] ?? null) !== placement.nextScreenId) throw new DocumentMoveConflict();
    const candidate = new Y.Doc({ gc: doc.gc, gcFilter: doc.gcFilter });
    try {
        Y.applyUpdate(candidate, Y.encodeStateAsUpdate(doc));
        // Identical client/clock allocation makes the encoded-byte budget match the real insertion.
        candidate.clientID = doc.clientID;
        insertCopy(candidate, screen, source.overlays.map(o => o.id), placement, index, origin);
        if (Y.encodeStateAsUpdate(candidate).byteLength > DRAFT_MAX_STATE_BYTES) return invalidDraft();
        materializeDraft(candidate);
    } finally { candidate.destroy(); }
    insertCopy(doc, screen, source.overlays.map(o => o.id), placement, index, origin);
    return { screen, placement };
}
