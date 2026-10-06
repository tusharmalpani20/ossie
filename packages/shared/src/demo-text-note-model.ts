import * as Y from 'yjs';
import type { DemoTextNote, DemoTextNoteInput } from './draft-types';
import { DRAFT_MAX_ACTIONS, DRAFT_MAX_STATE_BYTES, draftId, invalidDraft, materializeDraft, materializeDemoTextNote, validateDemoHighlightRect, validateDemoHighlightText } from './draft-validation';
import { validateDemoHighlightPlacement, type DemoHighlightPlacement } from './demo-highlight-model';
import { DocumentMoveConflict } from './document-ordering';

export type DemoTextNotePlacement = DemoHighlightPlacement;
export function validateDemoTextNotePlacement(value: unknown): DemoTextNotePlacement { return validateDemoHighlightPlacement(value); }
export function validateDemoTextNoteInput(value: unknown): DemoTextNoteInput {
    if (!value || typeof value !== 'object' || Array.isArray(value) || Reflect.ownKeys(value).length !== 2 || Reflect.ownKeys(value).some(key => typeof key !== 'string' || !['title', 'rect'].includes(key))) return invalidDraft();
    const input = value as Record<string, unknown>;
    return { title: validateDemoHighlightText(input.title, false).trim(), rect: validateDemoHighlightRect(input.rect) };
}
/** Only initial creation normalizes the name; decoding preserves retained literals. */
export function initialDemoTextNote(id: string, input: DemoTextNoteInput): DemoTextNote {
    const prepared = validateDemoTextNoteInput(input);
    return { id: draftId(id), type: 'text', title: prepared.title, body: { type: 'doc', content: [{ type: 'paragraph', content: [] }] }, rect: prepared.rect, enabled: true };
}
export function canonicalInitialDemoTextNote(id: string, input: DemoTextNoteInput) { return JSON.stringify(initialDemoTextNote(id, input)); }
function insert(doc: Y.Doc, note: DemoTextNote, placement: DemoTextNotePlacement, index: number, origin: object) {
    const root = doc.getMap('draft'), overlays = root.get('overlays') as Y.Map<Y.Map<unknown>>, screens = root.get('screens') as Y.Map<Y.Map<unknown>>;
    const body = new Y.XmlFragment(); body.insert(0, [new Y.XmlElement('paragraph')]);
    doc.transact(() => {
        overlays.set(note.id, new Y.Map<unknown>([['id', note.id], ['type', 'text'], ['title', new Y.Text(note.title)], ['body', body], ['rect', new Y.Map(Object.entries(note.rect))], ['enabled', true], ['screenId', placement.screenId], ['deleted', false]]));
        (screens.get(placement.screenId)!.get('overlayOrder') as Y.Array<string>).insert(index, [note.id]);
    }, origin);
}
/** Trusted semantic callers own authority and persistence; no raw admission is granted. */
export function createDemoTextNote(doc: Y.Doc, id: string, input: DemoTextNoteInput, raw: DemoTextNotePlacement, origin: object) {
    if (!origin || typeof origin !== 'object') return invalidDraft();
    const note = initialDemoTextNote(id, input), placement = validateDemoTextNotePlacement(raw), draft = materializeDraft(doc);
    if (draft.kind !== 'demo') return invalidDraft();
    const root = doc.getMap('draft'), overlays = root.get('overlays') as Y.Map<unknown>;
    if (['overlays', 'screens', 'chapters'].some(key => (root.get(key) as Y.Map<unknown>).has(id)) || overlays.size >= DRAFT_MAX_ACTIONS) return invalidDraft();
    const screen = draft.chapters.flatMap(chapter => chapter.screens).find(screen => screen.id === placement.screenId);
    if (!screen) throw new DocumentMoveConflict();
    const ids = screen.overlays.map(overlay => overlay.id), index = placement.nextOverlayId === null ? ids.length : ids.indexOf(placement.nextOverlayId);
    if (index < 0 || (ids[index - 1] ?? null) !== placement.previousOverlayId || (ids[index] ?? null) !== placement.nextOverlayId) throw new DocumentMoveConflict();
    // Identical GC policy and client clock make scratch allocation match live bytes.
    const candidate = new Y.Doc({ gc: doc.gc, gcFilter: doc.gcFilter });
    try {
        Y.applyUpdate(candidate, Y.encodeStateAsUpdate(doc)); candidate.clientID = doc.clientID;
        insert(candidate, note, placement, index, origin);
        if (Y.encodeStateAsUpdate(candidate).byteLength > DRAFT_MAX_STATE_BYTES) return invalidDraft();
        materializeDraft(candidate);
    } finally { candidate.destroy(); }
    insert(doc, note, placement, index, origin);
    return { note, placement };
}
export function demoTextNoteRecords(doc: Y.Doc) {
    if (materializeDraft(doc).kind !== 'demo') return [];
    const overlays = doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>;
    return [...overlays].filter(([, map]) => map.get('type') === 'text').map(([id, map]) => ({ id, screenId: map.get('screenId') as string, deleted: map.get('deleted') === true, note: materializeDemoTextNote(id, map) })).sort((a, b) => a.id.localeCompare(b.id));
}
