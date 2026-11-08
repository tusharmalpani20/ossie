import * as Y from 'yjs';
import type { DemoGuideDestination } from './draft-types';
import { draftId, invalidDraft, materializeDraft } from './draft-validation';
/** Retained targets may be orphaned; only forward authoring requires a visible target. */
export function validateDemoGuideDestination(value: unknown): DemoGuideDestination {
    if (!value || typeof value !== 'object' || Array.isArray(value))
        return invalidDraft();
    const data = value as Record<string, unknown>, type = data.type;
    const target = type === 'screen' ? 'screenId' : type === 'chapter' ? 'chapterId' : type === 'url' ? 'url' : null;
    if (!['none', 'next', 'finish', 'screen', 'chapter', 'url'].includes(String(type)) || Object.keys(data).length !== (target ? 2 : 1) || Object.keys(data).some(k => k !== 'type' && k !== target))
        return invalidDraft();
    if (type === 'screen')
        return { type, screenId: draftId(data.screenId) };
    if (type === 'chapter')
        return { type, chapterId: draftId(data.chapterId) };
    if (type === 'url') {
        const url = data.url;
        if (typeof url !== 'string' || url.length === 0 || url.length > 2048 || /[\u0000-\u0020\u007f-\u009f]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(url))
            return invalidDraft();
        let parsed: URL;
        try {
            parsed = new URL(url);
        }
        catch {
            return invalidDraft();
        }
        const loopback = parsed.hostname === 'localhost' || parsed.hostname === '[::1]' || /^127\.(?:\d{1,3}\.){2}\d{1,3}$/.test(parsed.hostname);
        if (parsed.username || parsed.password || !/^https?:\/\//i.test(url) || (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && loopback)))
            return invalidDraft();
        return { type, url };
    }
    return { type: type as 'none' | 'next' | 'finish' };
}
export function getDraftGuideDestination(doc: Y.Doc, guideId: string): Y.Map<unknown> {
    const id = draftId(guideId), draft = materializeDraft(doc);
    if (draft.kind !== 'demo' || !draft.chapters.some(c => c.screens.some(s => s.overlays.some(g => g.type === 'guide' && g.id === id))))
        return invalidDraft();
    return ((doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(id)!.get('destination')) as Y.Map<unknown>;
}
/** Couple type/target in one retained-map transaction, preserving unrelated native history. */
export function editDraftGuideDestination(doc: Y.Doc, guideId: string, value: DemoGuideDestination, origin: object): boolean {
    if (!origin || typeof origin !== 'object')
        return invalidDraft();
    const next = validateDemoGuideDestination(value), map = getDraftGuideDestination(doc, guideId);
    if (JSON.stringify(validateDemoGuideDestination(map.toJSON())) === JSON.stringify(next))
        return false;
    doc.transact(() => { for (const key of [...map.keys()])
        if (!Object.hasOwn(next, key))
            map.delete(key); for (const [key, value] of Object.entries(next))
        if (map.get(key) !== value)
            map.set(key, value); }, origin);
    return true;
}

/** Buttons always have an action; staying in place is a Guide-only option. */
export function validateDemoCtaDestination(value: unknown): DemoGuideDestination {
    const destination = validateDemoGuideDestination(value);
    return destination.type === 'none' ? invalidDraft() : destination;
}
