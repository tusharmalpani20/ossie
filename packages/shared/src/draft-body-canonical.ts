import * as Y from 'yjs';
import type { DraftBody } from './draft-types';
import { DRAFT_BODY_MAX_CHARACTERS, DRAFT_BODY_MAX_DEPTH, DRAFT_BODY_MAX_NODES, materializeDraftBody } from './draft-body-validation';
import { DRAFT_MAX_CANONICAL_BYTES, invalidDraft } from './draft-validation';

/** Bound plain JSON before recursion or native allocation; never invoke getters. */
function preflight(value: unknown) {
    const ancestors = new Set<object>(); let objects = 0, bytes = 0;
    const charge = (size: number) => { bytes += size; if (bytes > DRAFT_MAX_CANONICAL_BYTES) invalidDraft(); };
    const string = (value: string) => {
        if (value.length > DRAFT_BODY_MAX_CHARACTERS || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value)) return invalidDraft();
        charge(new TextEncoder().encode(JSON.stringify(value)).byteLength);
    };
    function visit(value: unknown, depth: number): void {
        if (depth > DRAFT_BODY_MAX_DEPTH * 3 + 4) return invalidDraft();
        if (typeof value === 'string') return string(value);
        if (value === null || typeof value === 'boolean') { charge(JSON.stringify(value).length); return; }
        if (typeof value === 'number' && Number.isFinite(value)) { charge(String(value).length); return; }
        if (!value || typeof value !== 'object' || ++objects > DRAFT_BODY_MAX_NODES * 10 || ancestors.has(value)) return invalidDraft();
        const array = Array.isArray(value);
        if (Object.getPrototypeOf(value) !== (array ? Array.prototype : Object.prototype)) return invalidDraft();
        const keys = Reflect.ownKeys(value);
        if (keys.length > DRAFT_BODY_MAX_NODES + 1 || keys.some(key => typeof key !== 'string')) return invalidDraft();
        const descriptors = Object.getOwnPropertyDescriptors(value);
        if (Object.values(descriptors).some(descriptor => !Object.hasOwn(descriptor, 'value'))) return invalidDraft();
        if (array && (value.length > DRAFT_BODY_MAX_NODES || keys.length !== value.length + 1 || keys.some(key => key !== 'length' && !/^(0|[1-9][0-9]*)$/.test(key as string)))) return invalidDraft();
        ancestors.add(value); charge(2);
        try {
            let first = true;
            for (const key of keys as string[]) {
                if (array && key === 'length') continue;
                if (!descriptors[key]!.enumerable) return invalidDraft();
                if (!first) charge(1); first = false;
                if (!array) { string(key); charge(1); }
                visit(descriptors[key]!.value, depth + 1);
            }
        } finally { ancestors.delete(value); }
    }
    visit(value, 0);
}
function equal(left: unknown, right: unknown): boolean {
    if (left === right) return true;
    if (!left || !right || typeof left !== 'object' || typeof right !== 'object' || Array.isArray(left) !== Array.isArray(right)) return false;
    const a = Object.keys(left), b = Object.keys(right);
    return a.length === b.length && a.every(key => Object.hasOwn(right, key) && equal(Reflect.get(left, key), Reflect.get(right, key)));
}
function object(value: unknown): Record<string, unknown> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return invalidDraft();
    return value as Record<string, unknown>;
}
function converted(value: unknown, copy: boolean): Y.XmlFragment | undefined {
    preflight(value);
    const body = object(value);
    if (body.type !== 'doc' || !Array.isArray(body.content)) return invalidDraft();
    let nodes = 1, characters = 0;
    function node(value: unknown, depth: number): Y.XmlElement | Y.XmlText {
        if (++nodes > DRAFT_BODY_MAX_NODES || depth > DRAFT_BODY_MAX_DEPTH) return invalidDraft();
        const current = object(value);
        if (current.type === 'markdown') {
            if (typeof current.text !== 'string' || (characters += current.text.length) > DRAFT_BODY_MAX_CHARACTERS) return invalidDraft();
            const result = new Y.XmlElement('markdown'), source = new Y.XmlText();
            source.insert(0, current.text); result.insert(0, [source]); return result;
        }
        if (current.type === 'text') {
            if (typeof current.text !== 'string' || (characters += current.text.length) > DRAFT_BODY_MAX_CHARACTERS) return invalidDraft();
            const marks: Record<string, unknown> = {};
            if (current.marks !== undefined) {
                if (!Array.isArray(current.marks) || current.marks.length > 3) return invalidDraft();
                for (const raw of current.marks) {
                    const mark = object(raw);
                    if (!['bold', 'italic', 'link'].includes(mark.type as string)) return invalidDraft();
                    marks[mark.type as string] = mark.type === 'link' ? { ...object(mark.attrs) } : {};
                }
            }
            const result = new Y.XmlText(); result.insert(0, current.text, marks); return result;
        }
        if (!['paragraph', 'heading', 'hardBreak', 'bulletList', 'orderedList', 'listItem'].includes(current.type as string)) return invalidDraft();
        const result = new Y.XmlElement(current.type as string);
        if (current.type === 'heading' || current.type === 'orderedList') {
            const attrs = object(current.attrs), key = current.type === 'heading' ? 'level' : 'start';
            result.setAttribute(key, attrs[key] as string);
        }
        if (current.type !== 'hardBreak') {
            if (!Array.isArray(current.content)) return invalidDraft();
            result.insert(0, current.content.map(child => node(child, depth + 1)));
        }
        return result;
    }
    const fragment = new Y.XmlFragment(); fragment.insert(0, body.content.map(child => node(child, 1)));
    const doc = new Y.Doc();
    try {
        doc.getMap('validation').set('body', fragment);
        // Native grammar alone decides valid structures/marks/URLs. Exact comparison
        // rejects discarded extras and implicit defaults without depending on key order.
        if (!equal(value, materializeDraftBody(fragment))) return invalidDraft();
        return copy ? fragment.clone() : undefined;
    } finally { doc.destroy(); }
}
/** Returns a detached independent fragment, suitable for trusted native insertion. */
export function draftBodyToNative(value: unknown): Y.XmlFragment { return converted(value, true)!; }
export function validateCanonicalDraftBody(value: unknown): asserts value is DraftBody { converted(value, false); }
